"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { isSameDay, startOfDay } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Plus, Search, Settings2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useCan } from "@/hooks/use-can";
import { cn } from "@/lib/utils";
import { fetchCalendarTasks, fetchTaskTypes, updateTask } from "@/lib/tasks/api";
import {
  bucketOf,
  byDue,
  daysBetween,
  dueForBucket,
  filterTasks,
  isOverdue,
  moveToDay,
  shiftCursor,
  visibleRange,
  type CalendarView,
  type StatusFilter,
  type Task,
  type TaskType,
} from "@/lib/tasks/tasks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TaskDialog, type TaskDraft, type TaskPerson } from "@/components/tasks/task-dialog";
import { TaskTypesDialog } from "@/components/tasks/task-types-dialog";
import { DUE_COLOR, TaskCardBody } from "@/components/tasks/task-card";
import {
  BoardView,
  ListView,
  MonthView,
  TimeGridView,
  type DropTarget,
} from "@/components/tasks/calendar-views";

const VIEWS: CalendarView[] = ["board", "day", "week", "month", "list"];
const STATUSES: StatusFilter[] = ["open", "overdue", "done", "all"];
const VIEW_KEY = "wacrm:calendar-view";
const SELECT_CLASS =
  "h-9 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground outline-none focus:border-primary";

export default function CalendarPage() {
  const t = useTranslations("Tasks");
  const locale = useLocale();
  const supabase = createClient();
  const { accountId, profile } = useAuth();
  const canEdit = useCan("send-messages");
  const canManageTypes = useCan("edit-settings");

  const [view, setView] = useState<CalendarView>("board");
  const [cursor, setCursor] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [types, setTypes] = useState<TaskType[]>([]);
  const [people, setPeople] = useState<TaskPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const [search, setSearch] = useState("");
  const [typeIds, setTypeIds] = useState<string[]>([]);
  const [assignee, setAssignee] = useState("");
  const [status, setStatus] = useState<StatusFilter>("open");

  const [dialog, setDialog] = useState<{ task: Task | null; draft?: TaskDraft } | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const [dragging, setDragging] = useState<Task | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY) as CalendarView | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved && VIEWS.includes(saved)) setView(saved);
    } catch {
      // Storage may be blocked; the default view is fine.
    }
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  function changeView(next: CalendarView) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Same as above.
    }
  }

  const range = useMemo(() => visibleRange(view, cursor), [view, cursor]);
  const seq = useRef(0);

  const loadTasks = useCallback(async () => {
    if (!accountId) return;
    const current = ++seq.current;
    try {
      const rows = await fetchCalendarTasks(supabase, accountId, range);
      if (current !== seq.current) return;
      setTasks(rows);
      setNow(new Date());
      setFailed(false);
    } catch (error) {
      console.error("[calendar]", error);
      if (current === seq.current) setFailed(true);
    }
    if (current === seq.current) setLoading(false);
  }, [supabase, accountId, range]);

  const loadTypes = useCallback(async () => {
    if (!accountId) return;
    try {
      setTypes(await fetchTaskTypes(supabase, accountId));
    } catch (error) {
      console.error("[calendar]", error);
    }
  }, [supabase, accountId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (!accountId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTypes();
    void supabase
      .from("profiles")
      .select("id, full_name, email")
      .eq("account_id", accountId)
      .order("full_name")
      .then(({ data }) => setPeople((data ?? []) as TaskPerson[]));
  }, [supabase, accountId, loadTypes]);

  // Another tab or teammate changed something: refetch, at most twice a second.
  useEffect(() => {
    if (!accountId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`calendar:${accountId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void loadTasks(), 500);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [supabase, accountId, loadTasks]);

  const mine = useMemo(
    () => filterTasks(tasks, { search, typeIds, assignee, status: "all" }, now),
    [tasks, search, typeIds, assignee, now],
  );
  const shown = useMemo(
    () => filterTasks(mine, { search: "", typeIds: [], assignee: "", status }, now).sort(byDue),
    [mine, status, now],
  );
  const inView = view === "list" ? shown.filter((x) => status === "open" || status === "overdue" || new Date(x.due_at) >= range.from) : shown;

  const open = mine.filter((x) => x.status === "open");
  const stats = [
    { key: "overdue", value: open.filter((x) => isOverdue(x, now)).length, color: DUE_COLOR.overdue },
    { key: "today", value: open.filter((x) => isSameDay(new Date(x.due_at), now) && !isOverdue(x, now)).length, color: DUE_COLOR.today },
    { key: "open", value: open.length, color: "#3b82f6" },
    { key: "doneToday", value: mine.filter((x) => x.completed_at && isSameDay(new Date(x.completed_at), now)).length, color: "#8b5cf6" },
  ] as const;

  /** Applies the change on screen first and undoes it if the server refuses. */
  async function change(task: Task, patch: Partial<Pick<Task, "due_at" | "all_day" | "status">>, message: string) {
    setTasks((prev) => prev.map((x) => (x.id === task.id ? { ...x, ...patch } : x)));
    try {
      await updateTask(supabase, task.id, patch);
      toast.success(message);
    } catch (error) {
      console.error("[calendar]", error);
      toast.error(t("toastFailed"));
    }
    void loadTasks();
  }

  function toggle(task: Task) {
    // Completing goes through the dialog so the result gets written down.
    if (task.status === "open") setDialog({ task });
    else void change(task, { status: "open" }, t("toastReopened"));
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    const task = active.data.current?.task as Task | undefined;
    const target = over?.data.current?.target as DropTarget | undefined;
    if (!task || !target) return;

    let due: Date | null;
    let allDay = task.all_day;
    if (target.kind === "slot") {
      due = target.at;
      allDay = false;
    } else if (target.kind === "allDay") {
      due = startOfDay(target.day);
      allDay = true;
    } else if (target.kind === "day") {
      due = moveToDay(task.due_at, target.day);
    } else {
      if (bucketOf(task, new Date()) === target.bucket) return;
      due = dueForBucket(task, target.bucket, new Date());
    }
    if (!due || (due.getTime() === new Date(task.due_at).getTime() && allDay === task.all_day)) return;
    void change(task, { due_at: due.toISOString(), all_day: allDay }, t("toastRescheduled"));
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  const title =
    view === "month"
      ? cursor.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : view === "week"
        ? `${range.from.toLocaleDateString(locale, { day: "numeric", month: "short" })} – ${range.to.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}`
        : cursor.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });

  const filtered = !!search || typeIds.length > 0 || !!assignee || status !== "open";
  const viewProps = {
    tasks: inView,
    days: daysBetween(range.from, range.to).slice(0, 42),
    cursor,
    now,
    canEdit,
    onOpen: (task: Task) => setDialog({ task }),
    onToggle: toggle,
    onCreate: (draft: TaskDraft) => setDialog({ task: null, draft }),
    onPickDay: (day: Date) => {
      setCursor(day);
      changeView("day");
    },
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-border bg-card p-0.5" role="tablist" aria-label={t("view")}>
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => changeView(v)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {t(`views.${v}`)}
            </button>
          ))}
        </div>
        {(view === "day" || view === "week" || view === "month") && (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label={t("previous")} onClick={() => setCursor(shiftCursor(view, cursor, -1))}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="outline" onClick={() => setCursor(new Date())}>
              {t("today")}
            </Button>
            <Button variant="outline" size="icon" aria-label={t("next")} onClick={() => setCursor(shiftCursor(view, cursor, 1))}>
              <ChevronRight className="size-4" />
            </Button>
            <span className="ml-2 text-sm font-semibold text-foreground first-letter:uppercase">{title}</span>
          </div>
        )}
        <div className="ml-auto flex gap-2">
          {canManageTypes && (
            <Button variant="outline" onClick={() => setTypesOpen(true)}>
              <Settings2 className="size-4" />
              {t("types")}
            </Button>
          )}
          {canEdit && (
            <Button onClick={() => setDialog({ task: null })}>
              <Plus className="size-4" />
              {t("newTask")}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.key} className="rounded-xl border border-border bg-card px-3 py-2" style={{ borderLeft: `3px solid ${s.color}` }}>
            <p className="text-xl font-semibold tabular-nums text-foreground">{s.value}</p>
            <p className="text-xs text-muted-foreground">{t(`stats.${s.key}`)}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="w-56 border-border bg-card pl-8" />
        </div>
        <select aria-label={t("status")} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className={SELECT_CLASS}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`statuses.${s}`)}
            </option>
          ))}
        </select>
        <select aria-label={t("assignee")} value={assignee} onChange={(e) => setAssignee(e.target.value)} className={SELECT_CLASS}>
          <option value="">{t("everyone")}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === profile?.id ? t("me") : p.full_name || p.email}
            </option>
          ))}
          <option value="none">{t("unassigned")}</option>
        </select>
        {types.map((type) => {
          const on = typeIds.includes(type.id);
          return (
            <button
              key={type.id}
              type="button"
              aria-pressed={on}
              onClick={() => setTypeIds(on ? typeIds.filter((x) => x !== type.id) : [...typeIds, type.id])}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", on ? "text-foreground" : "border-border text-muted-foreground hover:bg-muted")}
              style={on ? { borderColor: type.color, backgroundColor: `${type.color}26` } : undefined}
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: type.color }} />
              {type.name}
            </button>
          );
        })}
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setTypeIds([]);
              setAssignee("");
              setStatus("open");
            }}
          >
            <X className="size-4" />
            {t("clearFilters")}
          </Button>
        )}
      </div>

      {failed ? (
        <div className="rounded-xl border border-red-500/40 bg-card py-12 text-center text-sm text-muted-foreground">
          <p>{t("loadFailed")}</p>
          <Button variant="outline" className="mt-3" onClick={() => void loadTasks()}>
            {t("retry")}
          </Button>
        </div>
      ) : loading ? (
        <div className="h-96 animate-pulse rounded-xl bg-muted/50" />
      ) : (
        <DndContext
          id="calendar"
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={({ active }) => setDragging(active.data.current?.task as Task)}
          onDragCancel={() => setDragging(null)}
          onDragEnd={onDragEnd}
        >
          {/* The columns only make sense for pending work. */}
          {view === "board" &&
            (status === "done" ? (
              <ListView {...viewProps} />
            ) : (
              <BoardView
                {...viewProps}
                tasks={inView.filter((x) => x.status === "open" || new Date(x.due_at) >= startOfDay(now))}
              />
            ))}
          {(view === "day" || view === "week") && <TimeGridView key={view} {...viewProps} />}
          {view === "month" && <MonthView {...viewProps} />}
          {view === "list" && <ListView {...viewProps} />}
          <DragOverlay dropAnimation={null}>
            {dragging && (
              <div className="w-56 cursor-grabbing">
                <TaskCardBody task={dragging} now={now} canEdit={false} variant="card" showDate onOpen={() => {}} onToggle={() => {}} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}

      <TaskDialog
        open={!!dialog}
        onOpenChange={(value) => !value && setDialog(null)}
        task={dialog?.task ?? null}
        draft={dialog?.draft}
        types={types}
        people={people}
        canEdit={canEdit}
        onChanged={() => void loadTasks()}
      />
      <TaskTypesDialog
        open={typesOpen}
        onOpenChange={setTypesOpen}
        types={types}
        onChanged={() => {
          void loadTypes();
          void loadTasks();
        }}
      />
    </div>
  );
}
