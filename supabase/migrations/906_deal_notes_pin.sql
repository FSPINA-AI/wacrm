-- 906_deal_notes_pin.sql — Edit a lead's notes and pin them above the chat.
ALTER TABLE public.deal_notes ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

DROP POLICY IF EXISTS deal_notes_update ON public.deal_notes;
CREATE POLICY deal_notes_update ON public.deal_notes FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id, 'agent')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND is_account_member(d.account_id, 'agent')));

-- Only the text and the pin change: never the lead, the author or the date.
REVOKE UPDATE ON public.deal_notes FROM authenticated;
GRANT UPDATE (body, pinned_at) ON public.deal_notes TO authenticated;
