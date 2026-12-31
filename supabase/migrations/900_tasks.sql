-- 900_tasks.sql — Tasks and calendar (custom module of this fork).
-- A task always belongs to a lead (deal); its contact is the lead's contact.
-- Numbered from 900 so it never collides with upstream migrations.

CREATE TABLE IF NOT EXISTS public.task_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 40),
  color TEXT NOT NULL DEFAULT '#3b82f6' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_task_types_account_name
  ON public.task_types (account_id, lower(btrim(name)));

CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  type_id UUID REFERENCES public.task_types(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 2000),
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_at TIMESTAMPTZ NOT NULL,
  all_day BOOLEAN NOT NULL DEFAULT false,
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 1440),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  result TEXT CHECK (length(result) <= 2000),
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tasks_account_status_due ON public.tasks (account_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_tasks_deal ON public.tasks (deal_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON public.tasks (assigned_to);

ALTER TABLE public.task_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS task_types_select ON public.task_types;
DROP POLICY IF EXISTS task_types_insert ON public.task_types;
DROP POLICY IF EXISTS task_types_update ON public.task_types;
DROP POLICY IF EXISTS task_types_delete ON public.task_types;
CREATE POLICY task_types_select ON public.task_types FOR SELECT USING (is_account_member(account_id));
CREATE POLICY task_types_insert ON public.task_types FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY task_types_update ON public.task_types FOR UPDATE USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY task_types_delete ON public.task_types FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS tasks_select ON public.tasks;
DROP POLICY IF EXISTS tasks_insert ON public.tasks;
DROP POLICY IF EXISTS tasks_update ON public.tasks;
DROP POLICY IF EXISTS tasks_delete ON public.tasks;
CREATE POLICY tasks_select ON public.tasks FOR SELECT USING (is_account_member(account_id));
CREATE POLICY tasks_insert ON public.tasks FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY tasks_update ON public.tasks FOR UPDATE USING (is_account_member(account_id, 'agent')) WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY tasks_delete ON public.tasks FOR DELETE USING (is_account_member(account_id, 'agent'));

REVOKE ALL ON public.task_types, public.tasks FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_types, public.tasks TO authenticated;
GRANT ALL ON public.task_types, public.tasks TO service_role;

-- Every linked row must belong to the task's account; completion stamps
-- are set by the database so the client cannot forge them.
CREATE OR REPLACE FUNCTION public.tasks_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.account_id <> OLD.account_id THEN
    RAISE EXCEPTION 'a task cannot change account' USING ERRCODE = 'check_violation';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.deal_id IS DISTINCT FROM OLD.deal_id)
     AND NOT EXISTS (SELECT 1 FROM deals WHERE id = NEW.deal_id AND account_id = NEW.account_id) THEN
    RAISE EXCEPTION 'deal belongs to another account' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.type_id IS DISTINCT FROM OLD.type_id)
     AND NOT EXISTS (SELECT 1 FROM task_types WHERE id = NEW.type_id AND account_id = NEW.account_id) THEN
    RAISE EXCEPTION 'task type belongs to another account' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to)
     AND NOT EXISTS (SELECT 1 FROM profiles WHERE id = NEW.assigned_to AND account_id = NEW.account_id) THEN
    RAISE EXCEPTION 'assignee is not a member of the account' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'open' THEN
    NEW.completed_at := NULL;
    NEW.completed_by := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.status = 'open' THEN
    NEW.completed_at := now();
    NEW.completed_by := auth.uid();
  ELSE
    NEW.completed_at := OLD.completed_at;
    -- NULL stays allowed so deleting a user can clear the reference.
    IF NEW.completed_by IS NOT NULL THEN NEW.completed_by := OLD.completed_by; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tasks_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tasks_guard ON public.tasks;
CREATE TRIGGER tasks_guard BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.tasks_guard();

-- A member who moves to another account keeps no tasks in the old one.
CREATE OR REPLACE FUNCTION public.tasks_unassign_former_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE tasks SET assigned_to = NULL
  WHERE assigned_to = NEW.id AND account_id = OLD.account_id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.tasks_unassign_former_member() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tasks_unassign_former_member ON public.profiles;
CREATE TRIGGER tasks_unassign_former_member AFTER UPDATE OF account_id ON public.profiles
  FOR EACH ROW WHEN (OLD.account_id IS DISTINCT FROM NEW.account_id)
  EXECUTE FUNCTION public.tasks_unassign_former_member();

-- Default types for existing and future accounts.
CREATE OR REPLACE FUNCTION public.seed_task_types()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO task_types (account_id, name, color, position) VALUES
    (NEW.id, 'Llamar', '#22c55e', 0),
    (NEW.id, 'Seguimiento', '#3b82f6', 1),
    (NEW.id, 'Prioridad', '#ef4444', 2),
    (NEW.id, 'Reunión', '#8b5cf6', 3),
    (NEW.id, 'Escribir', '#f59e0b', 4)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.seed_task_types() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS seed_task_types ON public.accounts;
CREATE TRIGGER seed_task_types AFTER INSERT ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.seed_task_types();

INSERT INTO public.task_types (account_id, name, color, position)
SELECT a.id, t.name, t.color, t.position
FROM public.accounts a
CROSS JOIN (VALUES ('Llamar', '#22c55e', 0), ('Seguimiento', '#3b82f6', 1), ('Prioridad', '#ef4444', 2),
                   ('Reunión', '#8b5cf6', 3), ('Escribir', '#f59e0b', 4)) AS t(name, color, position)
WHERE NOT EXISTS (SELECT 1 FROM public.task_types x WHERE x.account_id = a.id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tasks') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
  END IF;
END;
$$;
