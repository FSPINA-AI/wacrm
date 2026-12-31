import {
  addDays,
  addMinutes,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  endOfDay,
  endOfMonth,
  endOfWeek,
  isSameDay,
  set,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';

export interface TaskType {
  id: string;
  account_id: string;
  name: string;
  color: string;
  position: number;
}

export type TaskStatus = 'open' | 'done';

export interface Task {
  id: string;
  account_id: string;
  type_id: string | null;
  title: string;
  deal_id: string;
  assigned_to: string | null;
  due_at: string;
  all_day: boolean;
  duration_minutes: number;
  status: TaskStatus;
  result: string | null;
  completed_at: string | null;
  created_at: string;
  type?: TaskType | null;
  deal?: {
    id: string;
    title: string;
    contact?: { id: string; name: string | null; phone: string } | null;
  } | null;
  assignee?: { id: string; full_name: string | null; email: string } | null;
}

export type CalendarView = 'board' | 'day' | 'week' | 'month' | 'list';
export type StatusFilter = 'open' | 'overdue' | 'done' | 'all';
export const BUCKETS = ['overdue', 'today', 'tomorrow', 'week', 'later'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const SLOT_MINUTES = 30;
const WEEK = { weekStartsOn: 1 } as const;

type Due = Pick<Task, 'due_at' | 'all_day' | 'status'>;

/** All-day tasks only become overdue once their day is over. */
export function isOverdue(task: Due, now: Date): boolean {
  if (task.status === 'done') return false;
  const due = new Date(task.due_at);
  return (task.all_day ? endOfDay(due) : due) < now;
}

/** "This week" means the next 7 days, so the column is never empty on a Sunday. */
export function bucketOf(task: Due, now: Date): Bucket {
  if (isOverdue(task, now)) return 'overdue';
  const days = differenceInCalendarDays(new Date(task.due_at), now);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return days <= 7 ? 'week' : 'later';
}

/** Move to another day, keeping the time of day. */
export function moveToDay(dueAt: string, day: Date): Date {
  const due = new Date(dueAt);
  return set(startOfDay(day), {
    hours: due.getHours(),
    minutes: due.getMinutes(),
  });
}

export function nextSlot(now: Date): Date {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return addMinutes(
    startOfDay(now),
    (Math.floor(minutes / SLOT_MINUTES) + 1) * SLOT_MINUTES
  );
}

/** Due date after dropping a task on a board column; null = not a valid target. */
export function dueForBucket(
  task: Pick<Task, 'due_at' | 'all_day'>,
  bucket: Bucket,
  now: Date
): Date | null {
  if (bucket === 'overdue') return null;
  const offset = { today: 0, tomorrow: 1, week: 2, later: 8 }[bucket];
  const due = moveToDay(task.due_at, addDays(now, offset));
  // Dropping on "today" must not leave the task overdue.
  return bucket === 'today' && !task.all_day && due < now ? nextSlot(now) : due;
}

export const PRESETS = ['in15', 'in1h', 'tomorrow', 'nextWeek', 'nextMonth'] as const;
export type Preset = (typeof PRESETS)[number];

export function presetDate(preset: Preset, now: Date, keepTime: Date): Date {
  const at = (day: Date) => moveToDay(keepTime.toISOString(), day);
  switch (preset) {
    case 'in15':
      return set(addMinutes(now, 15), { seconds: 0, milliseconds: 0 });
    case 'in1h':
      return set(addMinutes(now, 60), { seconds: 0, milliseconds: 0 });
    case 'tomorrow':
      return at(addDays(now, 1));
    case 'nextWeek':
      return at(addWeeks(now, 1));
    case 'nextMonth':
      return at(addMonths(now, 1));
  }
}

export function visibleRange(view: CalendarView, cursor: Date) {
  if (view === 'day') return { from: startOfDay(cursor), to: endOfDay(cursor) };
  if (view === 'week')
    return { from: startOfWeek(cursor, WEEK), to: endOfWeek(cursor, WEEK) };
  if (view === 'month')
    return {
      from: startOfWeek(startOfMonth(cursor), WEEK),
      to: endOfWeek(endOfMonth(cursor), WEEK),
    };
  return { from: startOfDay(addDays(cursor, -30)), to: endOfDay(addDays(cursor, 365)) };
}

export function daysBetween(from: Date, to: Date): Date[] {
  const count = differenceInCalendarDays(to, from) + 1;
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}

export function shiftCursor(view: CalendarView, cursor: Date, step: 1 | -1): Date {
  if (view === 'month') return addMonths(cursor, step);
  if (view === 'week') return addWeeks(cursor, step);
  return addDays(cursor, step);
}

export interface TaskFilters {
  search: string;
  typeIds: string[];
  /** '' = everyone, 'none' = unassigned, otherwise a profile id. */
  assignee: string;
  status: StatusFilter;
}

const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function filterTasks(tasks: Task[], f: TaskFilters, now: Date): Task[] {
  const needle = fold(f.search.trim());
  return tasks.filter((task) => {
    if (f.typeIds.length && !f.typeIds.includes(task.type_id ?? 'none')) return false;
    if (f.assignee === 'none' ? task.assigned_to : f.assignee && task.assigned_to !== f.assignee)
      return false;
    if (f.status === 'open' && task.status !== 'open') return false;
    if (f.status === 'done' && task.status !== 'done') return false;
    if (f.status === 'overdue' && !isOverdue(task, now)) return false;
    if (!needle) return true;
    return fold(
      [task.title, task.result, task.deal?.title, task.deal?.contact?.name, task.deal?.contact?.phone, task.type?.name]
        .filter(Boolean)
        .join(' ')
    ).includes(needle);
  });
}

export const byDue = (a: Task, b: Task) =>
  a.due_at.localeCompare(b.due_at) || a.created_at.localeCompare(b.created_at);

export function tasksOnDay(tasks: Task[], day: Date): Task[] {
  return tasks.filter((t) => isSameDay(new Date(t.due_at), day));
}

export interface Placed {
  task: Task;
  top: number;
  height: number;
  column: number;
  columns: number;
}

/** Side-by-side layout for overlapping timed tasks. Units: minutes. */
export function layoutDay(tasks: Task[]): Placed[] {
  const items = tasks
    .filter((t) => !t.all_day)
    .map((task) => {
      const due = new Date(task.due_at);
      const top = due.getHours() * 60 + due.getMinutes();
      return { task, top, height: Math.min(Math.max(task.duration_minutes, 30), 1440 - top), column: 0, columns: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height);

  let group: Placed[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const item of group) item.columns = ends.length;
    group = [];
    ends = [];
  };
  for (const item of items) {
    if (group.length && item.top >= Math.max(...ends)) close();
    const free = ends.findIndex((end) => end <= item.top);
    item.column = free === -1 ? ends.length : free;
    ends[item.column] = item.top + item.height;
    group.push(item);
  }
  close();
  return items;
}

/** The open task that comes first, used for the indicator on lead cards. */
export function nextOpenTask<T extends Due>(tasks: T[] | undefined): T | null {
  return (tasks ?? [])
    .filter((t) => t.status === 'open')
    .reduce<T | null>((best, t) => (!best || t.due_at < best.due_at ? t : best), null);
}
