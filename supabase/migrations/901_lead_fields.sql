-- 901_lead_fields.sql — Custom fields for leads (deals), mirroring contact
-- custom fields, plus a display order for both catalogues.

ALTER TABLE public.custom_fields ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.deal_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  field_name TEXT NOT NULL CHECK (length(btrim(field_name)) BETWEEN 1 AND 80),
  field_type TEXT NOT NULL DEFAULT 'text',
  field_options JSONB,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deal_fields_account_name
  ON public.deal_fields (account_id, lower(btrim(field_name)));

CREATE TABLE IF NOT EXISTS public.deal_field_values (
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  field_id UUID NOT NULL REFERENCES public.deal_fields(id) ON DELETE CASCADE,
  value TEXT NOT NULL CHECK (length(value) <= 2000),
  PRIMARY KEY (deal_id, field_id)
);
CREATE INDEX IF NOT EXISTS idx_deal_field_values_field ON public.deal_field_values (field_id);

ALTER TABLE public.deal_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_field_values ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deal_fields_select ON public.deal_fields;
DROP POLICY IF EXISTS deal_fields_insert ON public.deal_fields;
DROP POLICY IF EXISTS deal_fields_update ON public.deal_fields;
DROP POLICY IF EXISTS deal_fields_delete ON public.deal_fields;
CREATE POLICY deal_fields_select ON public.deal_fields FOR SELECT USING (is_account_member(account_id));
CREATE POLICY deal_fields_insert ON public.deal_fields FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY deal_fields_update ON public.deal_fields FOR UPDATE USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY deal_fields_delete ON public.deal_fields FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS deal_field_values_select ON public.deal_field_values;
DROP POLICY IF EXISTS deal_field_values_write ON public.deal_field_values;
CREATE POLICY deal_field_values_select ON public.deal_field_values FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id)));
-- The lead and the field must belong to the same account.
CREATE POLICY deal_field_values_write ON public.deal_field_values FOR ALL
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id, 'agent')))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.deals d JOIN public.deal_fields f ON f.account_id = d.account_id
    WHERE d.id = deal_id AND f.id = field_id AND is_account_member(d.account_id, 'agent')));

REVOKE ALL ON public.deal_fields, public.deal_field_values FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_fields, public.deal_field_values TO authenticated;
GRANT ALL ON public.deal_fields, public.deal_field_values TO service_role;
