"use client";

import { useDraggable } from "@dnd-kit/core";
import { useLocale, useTranslations } from "next-intl";
import { Check, Circle, Clock } from "lucide-react";
import { addMinutes, differenceInCalendarDays } from "date-fns";
import { cn } from "@/lib/utils";
import { bucketOf, type Bucket, type Task } from "@/lib/tasks/tasks";

/** Same code as Kommo: red is late, green is today, gray can wait. */
export const DUE_COLOR: Record<Bucket, string> = {
  overdue: "#f37575",
  today: "#24bc8c",
  tomorrow: "#a3a9ad",
  week: "#a3a9ad",
  later: "#a3a9ad",
};

export interface TaskCardProps {
  task: Task;
  now: Date;
  canEdit: boolean;
  /** chip = one line (month), block = time grid, card = board and lists. */
  variant: "chip" | "block" | "card";
  showDate?: boolean;
  onOpen: (task: Task) => void;
  onToggle: (task: Task) => void;
}

export function useTaskTime() {
  const locale = useLocale();
  const t = useTranslations("Tasks");
  return (task: Task, now: Date, withDate = false) => {
    const due = new Date(task.due_at);
    const clock = (d: Date) => d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
    const time = task.all_day ? t("allDay") : clock(due);
    if (!withDate) return time;
    const days = differenceInCalendarDays(due, now);
    const day =
      days === 0
        ? t("buckets.today")
        : days === 1
          ? t("buckets.tomorrow")
          : due.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
    const end = !task.all_day && task.duration_minutes > 0 ? `-${clock(addMinutes(due, task.duration_minutes))}` : "";
    return `${day} ${time}${end}`;
  };
}

export function TaskCardBody({
  task,
  now,
  canEdit,
  variant,
  showDate,
  onOpen,
  onToggle,
}: TaskCardProps) {
  const t = useTranslations("Tasks");
  const formatTime = useTaskTime();
  const done = task.status === "done";
  const color = DUE_COLOR[done ? "later" : bucketOf(task, now)];
  const contact = task.deal?.contact?.name || task.deal?.contact?.phone;
  const lead = [task.deal?.title, contact].filter(Boolean).join(" · ");
  const label = task.title || task.type?.name || t("task");

  const time = (
    <span className="shrink-0 font-medium tabular-nums" style={{ color }}>
      {formatTime(task, now, showDate)}
    </span>
  );

  if (variant === "card")
    return (
      <div
        data-due={done ? "done" : bucketOf(task, now)}
        className={cn("flex w-full items-start gap-2.5 rounded-md border bg-card p-2.5 text-left text-xs shadow-sm", done && "opacity-60")}
        style={{ borderColor: color }}
      >
        <button
          type="button"
          disabled={!canEdit}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onToggle(task)}
          aria-label={t(done ? "reopen" : "complete")}
          title={t(done ? "reopen" : "complete")}
          className="group flex size-7 shrink-0 items-center justify-center rounded-full border"
          style={{ borderColor: color, color }}
        >
          <Check className={cn("size-4", !done && "hidden group-hover:block group-focus-visible:block")} />
          {!done && <Clock className="size-4 group-hover:hidden group-focus-visible:hidden" />}
        </button>
        <button type="button" onClick={() => onOpen(task)} className="min-w-0 flex-1 text-left">
          {lead && <span className="mb-0.5 block truncate text-sm text-primary">{lead}</span>}
          <span className="block text-muted-foreground">
            {time}
            {task.assignee && ` ${t("forPerson", { name: task.assignee.full_name || task.assignee.email })}`}
          </span>
          <span className={cn("mt-0.5 line-clamp-2 block text-sm text-foreground", done && "line-through")}>
            {task.type && (
              <>
                <span aria-hidden className="mr-1 inline-block size-2 rounded-full" style={{ backgroundColor: task.type.color }} />
                <b>{task.type.name}</b>
                {task.title && " — "}
              </>
            )}
            {task.title || (!task.type && label)}
          </span>
          {done && task.result && (
            <span className="mt-1 block text-muted-foreground">
              {t("result")}: {task.result}
            </span>
          )}
        </button>
      </div>
    );

  return (
    <div
      className={cn(
        "flex h-full w-full items-start gap-1.5 overflow-hidden rounded-md border border-border bg-card text-left text-xs shadow-sm",
        "px-1.5 py-1",
        done && "opacity-60",
      )}
      style={{ borderLeft: `3px solid ${color}`, backgroundColor: `${color}1f` }}
    >
      <button
        type="button"
        disabled={!canEdit}
        // Keeps the press from starting a drag on the card around it.
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onToggle(task)}
        aria-label={t(done ? "reopen" : "complete")}
        title={t(done ? "reopen" : "complete")}
        className={cn(
          "mt-px flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          done
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground text-transparent hover:border-primary hover:text-primary",
        )}
      >
        {done ? <Check className="size-3" /> : <Circle className="size-1.5" />}
      </button>
      <button type="button" onClick={() => onOpen(task)} className="min-w-0 flex-1 text-left">
        <span className={cn("flex gap-1.5", variant === "chip" ? "items-center" : "flex-wrap items-baseline")}>
          {time}
          <span className={cn("truncate font-medium text-foreground", done && "line-through")}>{label}</span>
        </span>
        {variant !== "chip" && lead && (
          <span className="mt-0.5 block truncate text-muted-foreground">{lead}</span>
        )}
      </button>
    </div>
  );
}

export function DraggableTask(props: TaskCardProps & { className?: string }) {
  const { task, canEdit, className } = props;
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: task.id,
    data: { task, variant: props.variant },
    disabled: !canEdit || task.status === "done",
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-task={task.id}
      className={cn("touch-manipulation", isDragging && "opacity-40", className)}
    >
      <TaskCardBody {...props} />
    </div>
  );
}
