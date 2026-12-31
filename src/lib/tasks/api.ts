import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllPages, type PageResult } from '@/lib/supabase/paged-query';
import type { Task, TaskType } from './tasks';

const TASK_SELECT =
  '*, type:task_types(*), deal:deals(id, title, contact:contacts(id, name, phone)), assignee:profiles!tasks_assigned_to_fkey(id, full_name, email)';

export type TaskInput = Pick<
  Task,
  'type_id' | 'title' | 'deal_id' | 'assigned_to' | 'due_at' | 'all_day' | 'duration_minutes'
>;

/** All open tasks plus the finished ones due inside the visible range. */
export function fetchCalendarTasks(
  db: SupabaseClient,
  accountId: string,
  range: { from: Date; to: Date }
): Promise<Task[]> {
  const from = range.from.toISOString();
  const to = range.to.toISOString();
  return fetchAllPages<Task>(
    (a, b) =>
      db
        .from('tasks')
        .select(TASK_SELECT)
        .eq('account_id', accountId)
        .or(`status.eq.open,and(due_at.gte.${from},due_at.lte.${to})`)
        .order('due_at')
        .order('id')
        .range(a, b) as unknown as PromiseLike<PageResult<Task>>
  );
}

export async function fetchDealTasks(db: SupabaseClient, dealId: string): Promise<Task[]> {
  const { data, error } = await db
    .from('tasks')
    .select(TASK_SELECT)
    .eq('deal_id', dealId)
    .order('due_at');
  if (error) throw new Error(error.message);
  return data as unknown as Task[];
}

export async function fetchTaskTypes(db: SupabaseClient, accountId: string): Promise<TaskType[]> {
  const { data, error } = await db
    .from('task_types')
    .select('*')
    .eq('account_id', accountId)
    .order('position')
    .order('created_at');
  if (error) throw new Error(error.message);
  return data as TaskType[];
}

export async function createTask(db: SupabaseClient, accountId: string, input: TaskInput) {
  const { error } = await db.from('tasks').insert({ ...input, account_id: accountId });
  if (error) throw new Error(error.message);
}

/**
 * RLS hides rows instead of raising, so an update that touches nothing is a
 * failure the user must hear about.
 */
export async function updateTask(
  db: SupabaseClient,
  id: string,
  patch: Partial<TaskInput & Pick<Task, 'status' | 'result'>>
) {
  const { data, error } = await db.from('tasks').update(patch).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('task not updated');
}

export async function deleteTask(db: SupabaseClient, id: string) {
  const { data, error } = await db.from('tasks').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('task not deleted');
}
