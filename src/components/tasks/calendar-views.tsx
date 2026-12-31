"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { addMinutes, format, isSameDay, isSameMonth, startOfDay } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  BUCKETS,
  SLOT_MINUTES,
  bucketOf,
  dueForBucket,
  layoutDay,
  tasksOnDay,
  type Bucket,
  type Task,
} from "@/lib/tasks/tasks";
import { DraggableTask, type TaskCardProps } from "./task-card";
import type { TaskDraft } from "./task-dialog";

/** What a drop area means; read back by the page in onDragEnd. */
export type DropTarget =
  | { kind: "bucket"; bucket: Bucket }
  | { kind: "day"; day: Date }
  | { kind: "allDay"; day: Date }
  | { kind: "slot"; at: Date };

export type ViewProps = Pick<TaskCardProps, "now" | "canEdit" | "onOpen" | "onToggle"> & {
  tasks: Task[];
  days: Date[];
  cursor: Date;
  onCreate: (draft: TaskDraft) => void;
  onPickDay: (day: Date) => void;
};

const SLOT_HEIGHT = 24;
const DAY_HEIGHT = (1440 / SLOT_MINUTES) * SLOT_HEIGHT;
const px = (minutes: number) => (minutes / SLOT_MINUTES) * SLOT_HEIGHT;

function DropArea({
  id,
  target,
  className,
  overClassName = "bg-primary/10",
  onClick,
  label,
  children,
}: {
  id: string;
  target: DropTarget;
  className?: string;
  overClassName?: string;
  onClick?: () => void;
  label?: string;
  children?: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { target } });
  return (
    <div
      ref={setNodeRef}
      data-drop={id}
      title={label}
      // Only the empty area creates; clicks on a task inside are its own.
      onClick={(e) => e.target === e.currentTarget && onClick?.()}
      className={cn(className, onClick && "cursor-pointer", isOver && overClassName)}
    >
      {children}
    </div>
  );
}

const BUCKET_COLOR: Record<Bucket, string> = {
  overdue: "#ef4444",
  today: "#22c55e",
  tomorrow: "#3b82f6",
  week: "#8b5cf6",
  later: "#94a3b8",
};

export function BoardView({ tasks, now, canEdit, onCreate, ...actions }: ViewProps) {
  const t = useTranslations("Tasks");
  return (
    <div className="flex gap-3 overflow-x-auto pb-4">
      {BUCKETS.map((bucket) => {
        const list = tasks.filter((task) => bucketOf(task, now) === bucket);
        const seed = { due_at: now.toISOString(), all_day: false };
        const due = dueForBucket(seed, bucket, now);
        return (
          <section key={bucket} className="flex min-w-52 flex-1 flex-col rounded-xl border border-border bg-muted/30">
            <header className="flex items-center gap-2 rounded-t-xl border-t-4 px-3 py-2.5" style={{ borderTopColor: BUCKET_COLOR[bucket] }}>
              <h2 className="text-sm font-semibold text-foreground">{t(`buckets.${bucket}`)}</h2>
              <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">{list.length}</span>
              {canEdit && due && (
                <button
                  type="button"
                  aria-label={t("newTask")}
                  onClick={() => onCreate({ due })}
                  className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Plus className="size-4" />
                </button>
              )}
            </header>
            <DropArea
              id={`bucket-${bucket}`}
              target={{ kind: "bucket", bucket }}
              className="min-h-64 flex-1 space-y-2 rounded-b-xl p-2"
              overClassName={bucket === "overdue" ? "" : undefined}
            >
              {list.map((task) => (
                <DraggableTask key={task.id} task={task} now={now} canEdit={canEdit} variant="card" showDate={bucket !== "today" && bucket !== "tomorrow"} {...actions} />
              ))}
            </DropArea>
          </section>
        );
      })}
    </div>
  );
}

export function TimeGridView({ tasks, days, now, canEdit, onCreate, onPickDay, ...actions }: ViewProps) {
  const t = useTranslations("Tasks");
  const locale = useLocale();
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Open on working hours instead of midnight.
    scroller.current?.scrollTo({ top: px(7.5 * 60) });
  }, []);
  const columns = { gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(${days.length > 1 ? "7rem" : "0"}, 1fr))` };
  const slots = Array.from({ length: 1440 / SLOT_MINUTES }, (_, i) => i * SLOT_MINUTES);

  return (
    <div ref={scroller} className="h-[calc(100vh-19rem)] min-h-96 overflow-auto rounded-xl border border-border bg-card">
      <div className="sticky top-0 z-20 grid border-b border-border bg-card" style={columns}>
        <div className="sticky left-0 z-10 bg-card" />
        {days.map((day) => {
          const today = isSameDay(day, now);
          return (
            <button key={day.toISOString()} type="button" onClick={() => onPickDay(day)} className="border-l border-border px-1 py-2 text-center hover:bg-muted">
              <span className="block text-xs text-muted-foreground">{day.toLocaleDateString(locale, { weekday: "short" })}</span>
              <span className={cn("inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold", today ? "bg-primary text-primary-foreground" : "text-foreground")}>
                {day.getDate()}
              </span>
            </button>
          );
        })}
        <div className="sticky left-0 z-10 border-t border-border bg-card px-1 py-1 text-[10px] text-muted-foreground">{t("allDay")}</div>
        {days.map((day) => (
          <DropArea
            key={day.toISOString()}
            id={`allday-${format(day, "yyyy-MM-dd")}`}
            target={{ kind: "allDay", day }}
            className="min-h-7 space-y-1 border-l border-t border-border p-0.5"
            onClick={canEdit ? () => onCreate({ due: startOfDay(day), allDay: true }) : undefined}
          >
            {tasksOnDay(tasks, day).filter((x) => x.all_day).map((task) => (
              <DraggableTask key={task.id} task={task} now={now} canEdit={canEdit} variant="chip" {...actions} />
            ))}
          </DropArea>
        ))}
      </div>
      <div className="grid" style={columns}>
        <div className="sticky left-0 z-10 bg-card" style={{ height: DAY_HEIGHT }}>
          {slots.filter((m) => m % 60 === 0 && m > 0).map((m) => (
            <span key={m} className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground" style={{ top: px(m) }}>
              {String(m / 60).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {days.map((day) => (
          <div key={day.toISOString()} className="relative border-l border-border" style={{ height: DAY_HEIGHT }}>
            {slots.map((m) => {
              const at = addMinutes(startOfDay(day), m);
              return (
                <DropArea
                  key={m}
                  id={`slot-${format(at, "yyyy-MM-dd'T'HH:mm")}`}
                  target={{ kind: "slot", at }}
                  className={cn("h-6", m % 60 === 0 ? "border-t border-border" : "border-t border-dashed border-border/40", canEdit && "hover:bg-muted/60")}
                  onClick={canEdit ? () => onCreate({ due: at }) : undefined}
                  label={format(at, "HH:mm")}
                />
              );
            })}
            {isSameDay(day, now) && (
              <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: px(now.getHours() * 60 + now.getMinutes()) }} />
            )}
            {layoutDay(tasksOnDay(tasks, day)).map(({ task, top, height, column, columns: n }) => (
              <div key={task.id} className="absolute z-[5] p-px" style={{ top: px(top), height: px(height), left: `${(column / n) * 100}%`, width: `${100 / n}%` }}>
                <DraggableTask task={task} now={now} canEdit={canEdit} variant="block" className="h-full" {...actions} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const MONTH_LIMIT = 4;

export function MonthView({ tasks, days, cursor, now, canEdit, onCreate, onPickDay, ...actions }: ViewProps) {
  const t = useTranslations("Tasks");
  const locale = useLocale();
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <div className="min-w-[46rem]">
        <div className="grid grid-cols-7 border-b border-border">
          {days.slice(0, 7).map((day) => (
            <div key={day.toISOString()} className="py-2 text-center text-xs font-medium text-muted-foreground">
              {day.toLocaleDateString(locale, { weekday: "short" })}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const list = tasksOnDay(tasks, day);
            return (
              <DropArea
                key={day.toISOString()}
                id={`day-${format(day, "yyyy-MM-dd")}`}
                target={{ kind: "day", day }}
                className={cn("min-h-28 min-w-0 space-y-1 border-b border-r border-border p-1", !isSameMonth(day, cursor) && "bg-muted/30")}
                onClick={
                  canEdit
                    ? () => {
                        const due = startOfDay(day);
                        due.setHours(9);
                        onCreate({ due });
                      }
                    : undefined
                }
              >
                <button
                  type="button"
                  onClick={() => onPickDay(day)}
                  className={cn("inline-flex size-6 items-center justify-center rounded-full text-xs font-medium", isSameDay(day, now) ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
                >
                  {day.getDate()}
                </button>
                {list.slice(0, MONTH_LIMIT).map((task) => (
                  <DraggableTask key={task.id} task={task} now={now} canEdit={canEdit} variant="chip" {...actions} />
                ))}
                {list.length > MONTH_LIMIT && (
                  <button type="button" onClick={() => onPickDay(day)} className="text-xs text-primary hover:underline">
                    {t("more", { count: list.length - MONTH_LIMIT })}
                  </button>
                )}
              </DropArea>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ListView({ tasks, ...actions }: Pick<ViewProps, "tasks" | "now" | "canEdit" | "onOpen" | "onToggle">) {
  const t = useTranslations("Tasks");
  if (!tasks.length)
    return <p className="rounded-xl border border-border bg-card py-16 text-center text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <div className="space-y-2">
      {tasks.map((task) => (
        <DraggableTask key={task.id} task={task} variant="card" showDate {...actions} />
      ))}
    </div>
  );
}
