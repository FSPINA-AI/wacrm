-- 904 — Argentine peso as the default currency of new accounts and leads.
ALTER TABLE public.accounts ALTER COLUMN default_currency SET DEFAULT 'ARS';
ALTER TABLE public.deals ALTER COLUMN currency SET DEFAULT 'ARS';
