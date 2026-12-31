"use client";

import { useDraggable } from "@dnd-kit/core";
import { useLocale, useTranslations } from "next-intl";
import { Check, Circle, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { isOverdue, type Task } from "@/lib/tasks/tasks";

const NO_TYPE_COLOR = "#94a3b8";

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
  return (task: Task, withDate = false) => {
    const due = new Date(task.due_at);
    const time = task.all_day
      ? t("allDay")
      : due.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
    if (!withDate) return time;
    return `${due.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })} · ${time}`;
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
  const color = task.type?.color ?? NO_TYPE_COLOR;
  const done = task.status === "done";
  const overdue = isOverdue(task, now);
  const contact = task.deal?.contact?.name || task.deal?.contact?.phone;
  const lead = [task.deal?.title, contact].filter(Boolean).join(" · ");
  const label = task.title || task.type?.name || t("task");

  return (
    <div
      className={cn(
        "flex h-full w-full items-start gap-1.5 overflow-hidden rounded-md border border-border bg-card text-left text-xs shadow-sm",
        variant === "card" ? "p-2.5" : "px-1.5 py-1",
        done && "opacity-60",
      )}
      style={{ borderLeft: `3px solid ${color}`, ...(variant !== "card" && { backgroundColor: `${color}1f` }) }}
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
          <span className={cn("shrink-0 tabular-nums", overdue ? "font-semibold text-red-500" : "text-muted-foreground")}>
            {formatTime(task, showDate)}
          </span>
          {variant === "card" && task.type && (
            <span className="font-medium" style={{ color }}>
              {task.type.name}
            </span>
          )}
          {variant !== "card" && (
            <span className={cn("truncate font-medium text-foreground", done && "line-through")}>{label}</span>
          )}
        </span>
        {variant === "card" && (
          <span className={cn("mt-1 line-clamp-2 block text-sm text-foreground", done && "line-through")}>{label}</span>
        )}
        {variant !== "chip" && lead && (
          <span className="mt-0.5 block truncate text-muted-foreground">{lead}</span>
        )}
        {variant === "card" && task.assignee && (
          <span className="mt-1 flex items-center gap-1 text-muted-foreground">
            <User className="size-3" />
            {task.assignee.full_name || task.assignee.email}
          </span>
        )}
        {variant === "card" && done && task.result && (
          <span className="mt-1 block text-muted-foreground">
            {t("result")}: {task.result}
          </span>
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
