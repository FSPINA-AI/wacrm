import { describe, expect, it } from 'vitest';
import {
  bucketOf, dueForBucket, filterTasks, isOverdue, layoutDay, moveToDay, nextOpenTask,
  nextSlot, presetDate, visibleRange, daysBetween, type Task,
} from './tasks';

const now = new Date(2027, 0, 6, 10, 10); // Wednesday
const task = (over: Partial<Task> & { at?: Date } = {}): Task => {
  const { at, ...rest } = over;
  return {
    id: 'x', account_id: 'a', type_id: null, title: 't', deal_id: 'd',
    assigned_to: null, due_at: (at ?? now).toISOString(), all_day: false, duration_minutes: 30,
    status: 'open', result: null, completed_at: null, created_at: '2027-01-01', ...rest,
  };
};

describe('due dates', () => {
  it('marks past tasks overdue, except done and all-day ones of today', () => {
    const at = new Date(2027, 0, 6, 9, 0);
    expect(isOverdue(task({ at }), now)).toBe(true);
    expect(isOverdue(task({ at, status: 'done' }), now)).toBe(false);
    expect(isOverdue(task({ at, all_day: true }), now)).toBe(false);
    expect(isOverdue(task({ at: new Date(2027, 0, 5), all_day: true }), now)).toBe(true);
  });
  it.each([
    [new Date(2027, 0, 5, 23), 'overdue'], [new Date(2027, 0, 6, 11), 'today'],
    [new Date(2027, 0, 7, 0), 'tomorrow'], [new Date(2027, 0, 13, 9), 'week'],
    [new Date(2027, 0, 14, 9), 'later'],
  ])('puts %s in %s', (at, bucket) => expect(bucketOf(task({ at }), now)).toBe(bucket));

  it('keeps the time when moving to another day', () => {
    expect(moveToDay(new Date(2027, 0, 6, 15, 45).toISOString(), new Date(2027, 1, 1, 3))).toEqual(
      new Date(2027, 1, 1, 15, 45));
  });
  it('every board column lands the task in that same column', () => {
    const old = task({ at: new Date(2026, 11, 20, 8, 0) });
    for (const b of ['today', 'tomorrow', 'week', 'later'] as const) {
      const due = dueForBucket(old, b, now)!;
      expect(bucketOf(task({ at: due }), now)).toBe(b);
    }
    expect(dueForBucket(old, 'overdue', now)).toBeNull();
  });
  it('rounds up to the next slot and applies presets', () => {
    expect(nextSlot(now)).toEqual(new Date(2027, 0, 6, 10, 30));
    expect(nextSlot(new Date(2027, 0, 6, 23, 45))).toEqual(new Date(2027, 0, 7, 0, 0));
    expect(presetDate('tomorrow', now, new Date(2027, 0, 1, 16, 0))).toEqual(new Date(2027, 0, 7, 16, 0));
    expect(presetDate('in15', now, now)).toEqual(new Date(2027, 0, 6, 10, 25));
  });
  it('covers whole weeks starting on Monday', () => {
    const { from, to } = visibleRange('month', now);
    expect(from.getDay()).toBe(1);
    expect(daysBetween(from, to).length % 7).toBe(0);
  });
});

describe('filters', () => {
  const list = [
    task({ id: '1', title: 'Llamar a José', type_id: 'c', assigned_to: 'p' }),
    task({ id: '2', title: 'Reunión', status: 'done' }),
  ];
  const base = { search: '', typeIds: [], assignee: '', status: 'all' as const };
  const ids = (f: object) => filterTasks(list, { ...base, ...f }, now).map((t) => t.id);
  it('combines search, type, assignee and status', () => {
    expect(ids({ search: 'jose' })).toEqual(['1']);
    expect(ids({ typeIds: ['c'] })).toEqual(['1']);
    expect(ids({ typeIds: ['none'] })).toEqual(['2']);
    expect(ids({ assignee: 'none' })).toEqual(['2']);
    expect(ids({ assignee: 'p' })).toEqual(['1']);
    expect(ids({ status: 'done' })).toEqual(['2']);
    expect(ids({ status: 'open' })).toEqual(['1']);
  });
});

describe('layout and next task', () => {
  it('splits overlapping tasks and leaves the rest full width', () => {
    const p = layoutDay([
      task({ id: 'a', at: new Date(2027, 0, 6, 9, 0), duration_minutes: 60 }),
      task({ id: 'b', at: new Date(2027, 0, 6, 9, 30) }),
      task({ id: 'c', at: new Date(2027, 0, 6, 10, 0) }),
    ]);
    expect(p.map((x) => [x.task.id, x.column, x.columns])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]]);
  });
  it('returns the earliest open task', () => {
    const early = task({ id: 'e', at: new Date(2027, 0, 1) });
    expect(nextOpenTask([task(), early, task({ id: 'd', at: new Date(2020, 0, 1), status: 'done' })])).toBe(early);
    expect(nextOpenTask([])).toBeNull();
  });
});
