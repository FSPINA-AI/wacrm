-- 902_deal_calls.sql — Recorded sales calls of a lead (custom module of this fork).

CREATE TABLE IF NOT EXISTS public.deal_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  started_at TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  answered BOOLEAN NOT NULL DEFAULT false,
  presented BOOLEAN NOT NULL DEFAULT false,
  closed BOOLEAN NOT NULL DEFAULT false,
  -- One row per recording, so retrying an upload cannot duplicate the call.
  audio_path TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (audio_path LIKE 'account-' || account_id::text || '/' || deal_id::text || '/%')
);
CREATE INDEX IF NOT EXISTS idx_deal_calls_deal ON public.deal_calls (deal_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_deal_calls_account ON public.deal_calls (account_id, started_at DESC);

ALTER TABLE public.deal_calls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deal_calls_select ON public.deal_calls;
DROP POLICY IF EXISTS deal_calls_insert ON public.deal_calls;
DROP POLICY IF EXISTS deal_calls_update ON public.deal_calls;
DROP POLICY IF EXISTS deal_calls_delete ON public.deal_calls;
CREATE POLICY deal_calls_select ON public.deal_calls FOR SELECT USING (is_account_member(account_id));
CREATE POLICY deal_calls_insert ON public.deal_calls FOR INSERT WITH CHECK (
  is_account_member(account_id, 'agent')
  AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND d.account_id = deal_calls.account_id));
CREATE POLICY deal_calls_update ON public.deal_calls FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (
    is_account_member(account_id, 'agent')
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND d.account_id = deal_calls.account_id));
CREATE POLICY deal_calls_delete ON public.deal_calls FOR DELETE USING (is_account_member(account_id, 'admin'));

REVOKE ALL ON public.deal_calls FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_calls TO authenticated;
GRANT ALL ON public.deal_calls TO service_role;

-- Private bucket: recordings are only reachable through short signed URLs.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('call-recordings', 'call-recordings', FALSE, 52428800, ARRAY['audio/mpeg'])
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- First path segment is `account-<account_id>`; compared as text so a
-- malformed path is refused instead of raising a cast error.
CREATE OR REPLACE FUNCTION public.can_access_recording(object_name TEXT, min_role account_role_enum)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.user_id = auth.uid()
      AND 'account-' || p.account_id::text = split_part(object_name, '/', 1)
      AND is_account_member(p.account_id, min_role));
$$;
REVOKE ALL ON FUNCTION public.can_access_recording(TEXT, account_role_enum) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_recording(TEXT, account_role_enum) TO authenticated, service_role;

DROP POLICY IF EXISTS call_recordings_select ON storage.objects;
DROP POLICY IF EXISTS call_recordings_insert ON storage.objects;
DROP POLICY IF EXISTS call_recordings_update ON storage.objects;
DROP POLICY IF EXISTS call_recordings_delete ON storage.objects;
CREATE POLICY call_recordings_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'call-recordings' AND public.can_access_recording(name, 'viewer'));
CREATE POLICY call_recordings_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'call-recordings' AND public.can_access_recording(name, 'agent'));
CREATE POLICY call_recordings_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'call-recordings' AND public.can_access_recording(name, 'agent'))
  WITH CHECK (bucket_id = 'call-recordings' AND public.can_access_recording(name, 'agent'));
CREATE POLICY call_recordings_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'call-recordings' AND public.can_access_recording(name, 'admin'));
