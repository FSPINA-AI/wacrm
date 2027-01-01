-- 905_deal_notes.sql — Dated notes of a lead. Scoped through the lead itself.
CREATE TABLE IF NOT EXISTS public.deal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deal_notes_deal ON public.deal_notes (deal_id, created_at DESC);

ALTER TABLE public.deal_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deal_notes_select ON public.deal_notes;
DROP POLICY IF EXISTS deal_notes_insert ON public.deal_notes;
DROP POLICY IF EXISTS deal_notes_delete ON public.deal_notes;
CREATE POLICY deal_notes_select ON public.deal_notes FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id)));
CREATE POLICY deal_notes_insert ON public.deal_notes FOR INSERT WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id, 'agent')));
CREATE POLICY deal_notes_delete ON public.deal_notes FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id, 'agent')));

REVOKE ALL ON public.deal_notes FROM anon;
GRANT SELECT, INSERT, DELETE ON public.deal_notes TO authenticated;
GRANT ALL ON public.deal_notes TO service_role;
