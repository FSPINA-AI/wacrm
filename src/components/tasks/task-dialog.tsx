"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, GitBranch, RotateCcw, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { createTask, deleteTask, updateTask, type TaskInput } from "@/lib/tasks/api";
import {
  PRESETS,
  nextSlot,
  presetDate,
  type Task,
  type TaskType,
} from "@/lib/tasks/tasks";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface TaskPerson {
  id: string;
  full_name: string | null;
  email: string;
}

export interface TaskDraft {
  due?: Date;
  allDay?: boolean;
  /** Set when the dialog is opened from a lead: the lead cannot be changed. */
  deal?: { id: string; title: string };
}

interface TaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: Task | null;
  draft?: TaskDraft;
  types: TaskType[];
  people: TaskPerson[];
  canEdit: boolean;
  onChanged: () => void;
}

interface DealOption {
  id: string;
  title: string;
  contact?: { name: string | null; phone: string } | null;
}

const DURATIONS = [15, 30, 45, 60, 90, 120];
const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary";

export function TaskDialog(props: TaskDialogProps) {
  const { open, onOpenChange, task } = props;
  const t = useTranslations("Tasks");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-popover text-popover-foreground sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{task ? t("editTask") : t("newTask")}</DialogTitle>
        </DialogHeader>
        {/* Mounted per opening, so the fields always start from the props. */}
        {open && <TaskFields key={task?.id ?? "new"} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function TaskFields({
  onOpenChange,
  task,
  draft,
  types,
  people,
  canEdit,
  onChanged,
}: TaskDialogProps) {
  const t = useTranslations("Tasks");
  const supabase = createClient();
  const { accountId, profile } = useAuth();

  const [initial] = useState(() =>
    task ? new Date(task.due_at) : (draft?.due ?? nextSlot(new Date())),
  );
  const [typeId, setTypeId] = useState(task ? (task.type_id ?? "") : (types[0]?.id ?? ""));
  const [title, setTitle] = useState(task?.title ?? "");
  const [date, setDate] = useState(format(initial, "yyyy-MM-dd"));
  const [time, setTime] = useState(format(initial, "HH:mm"));
  const [allDay, setAllDay] = useState(task?.all_day ?? draft?.allDay ?? false);
  const [duration, setDuration] = useState(task?.duration_minutes ?? 30);
  const [assignee, setAssignee] = useState(
    task ? (task.assigned_to ?? "") : (profile?.id ?? ""),
  );
  const [dealId, setDealId] = useState(task?.deal_id ?? draft?.deal?.id ?? "");
  const [result, setResult] = useState(task?.result ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [search, setSearch] = useState("");
  const [deals, setDeals] = useState<DealOption[]>([]);
  const currentDeal: DealOption | null = task?.deal ?? draft?.deal ?? null;
  const lockedDeal = !!draft?.deal;

  useEffect(() => {
    if (lockedDeal || !accountId) return;
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        // Leads are searched by their own title and by their contact.
        const term = search.replace(/[%_,()\\"*]/g, " ").trim();
        const base = () =>
          supabase
            .from("deals")
            .select(`id, title, contact:contacts${term ? "!inner" : ""}(name, phone)`)
            .eq("account_id", accountId)
            .order("created_at", { ascending: false })
            .limit(30);
        const lists = term
          ? await Promise.all([
              supabase
                .from("deals")
                .select("id, title, contact:contacts(name, phone)")
                .eq("account_id", accountId)
                .ilike("title", `%${term}%`)
                .limit(30),
              base().or(`name.ilike.%${term}%,phone.ilike.%${term}%`, {
                referencedTable: "contacts",
              }),
            ])
          : [await base()];
        if (cancelled) return;
        const rows = lists.flatMap((l) => (l.data ?? []) as unknown as DealOption[]);
        setDeals([...new Map(rows.map((d) => [d.id, d])).values()]);
      },
      search ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, accountId, lockedDeal, supabase]);

  const [picked, setPicked] = useState<DealOption | null>(currentDeal);
  const options =
    picked && !deals.some((d) => d.id === picked.id) ? [picked, ...deals] : deals;

  const due = new Date(`${date}T${allDay ? "00:00" : time || "00:00"}`);
  const valid = !!dealId && !Number.isNaN(due.getTime());

  function applyPreset(preset: (typeof PRESETS)[number]) {
    const next = presetDate(preset, new Date(), new Date(`${date}T${time || "09:00"}`));
    if (Number.isNaN(next.getTime())) return;
    if (preset === "in15" || preset === "in1h") setAllDay(false);
    setDate(format(next, "yyyy-MM-dd"));
    setTime(format(next, "HH:mm"));
  }

  const input = (): TaskInput => ({
    type_id: typeId || null,
    title: title.trim(),
    deal_id: dealId,
    assigned_to: assignee || null,
    due_at: due.toISOString(),
    all_day: allDay,
    duration_minutes: duration,
  });

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    try {
      await action();
      toast.success(message);
      onOpenChange(false);
      onChanged();
    } catch (error) {
      console.error("[tasks]", error);
      toast.error(t("toastFailed"));
      setBusy(false);
    }
  }

  function save() {
    if (!valid) {
      toast.error(t(dealId ? "dateRequired" : "leadRequired"));
      return;
    }
    if (!task && !accountId) return;
    void run(
      () =>
        task
          ? updateTask(supabase, task.id, {
              ...input(),
              ...(task.status === "done" ? { result: result.trim() || null } : {}),
            })
          : createTask(supabase, accountId!, input()),
      t(task ? "toastSaved" : "toastCreated"),
    );
  }

  return (
    <>
      <fieldset disabled={!canEdit || busy} className="space-y-4">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("type")}>
          {types.map((type) => (
            <button
              key={type.id}
              type="button"
              role="radio"
              aria-checked={typeId === type.id}
              onClick={() => setTypeId(type.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                typeId === type.id
                  ? "text-foreground"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
              style={
                typeId === type.id
                  ? { borderColor: type.color, backgroundColor: `${type.color}26` }
                  : undefined
              }
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: type.color }} />
              {type.name}
            </button>
          ))}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="task-lead">{t("lead")}</Label>
          {lockedDeal ? (
            <p className="text-sm font-medium text-foreground">{draft?.deal?.title}</p>
          ) : (
            <>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchLead")}
                aria-label={t("searchLead")}
                className="border-border bg-muted"
              />
              <select
                id="task-lead"
                value={dealId}
                onChange={(e) => {
                  setDealId(e.target.value);
                  setPicked(options.find((d) => d.id === e.target.value) ?? null);
                }}
                className={SELECT_CLASS}
              >
                <option value="">{t("selectLead")}</option>
                {options.map((d) => (
                  <option key={d.id} value={d.id}>
                    {[d.title, d.contact?.name || d.contact?.phone].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="task-title">{t("description")}</Label>
          <Textarea
            id="task-title"
            value={title}
            maxLength={2000}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("descriptionPlaceholder")}
            className="min-h-16 border-border bg-muted"
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="task-date">{t("due")}</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="task-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-auto border-border bg-muted"
            />
            {!allDay && (
              <>
                <Input
                  type="time"
                  aria-label={t("time")}
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-auto border-border bg-muted"
                />
                <select
                  aria-label={t("duration")}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className={cn(SELECT_CLASS, "w-auto")}
                >
                  {[...new Set([...DURATIONS, duration])]
                    .sort((a, b) => a - b)
                    .map((m) => (
                      <option key={m} value={m}>
                        {t("minutes", { count: m })}
                      </option>
                    ))}
                </select>
              </>
            )}
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
                className="accent-primary"
              />
              {t("allDay")}
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
              >
                {t(`presets.${preset}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="task-assignee">{t("assignee")}</Label>
          <select
            id="task-assignee"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">{t("unassigned")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email}
              </option>
            ))}
          </select>
        </div>

        {task && (
          <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3">
            <Label htmlFor="task-result">{t("result")}</Label>
            <Textarea
              id="task-result"
              value={result}
              maxLength={2000}
              onChange={(e) => setResult(e.target.value)}
              placeholder={t("resultPlaceholder")}
              className="min-h-14 border-border bg-muted"
            />
            {task.status === "open" ? (
              <Button
                type="button"
                onClick={() =>
                  run(
                    () =>
                      updateTask(supabase, task.id, {
                        status: "done",
                        result: result.trim() || null,
                      }),
                    t("toastCompleted"),
                  )
                }
              >
                <Check className="size-4" />
                {t("complete")}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  run(
                    () => updateTask(supabase, task.id, { status: "open" }),
                    t("toastReopened"),
                  )
                }
              >
                <RotateCcw className="size-4" />
                {t("reopen")}
              </Button>
            )}
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {task &&
          canEdit &&
          (confirmDelete ? (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => run(() => deleteTask(supabase, task.id), t("toastDeleted"))}
            >
              {t("confirmDelete")}
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" />
              {t("delete")}
            </Button>
          ))}
        {task && !lockedDeal && (
          <Link
            href={`/pipelines?deal=${task.deal_id}`}
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            <GitBranch className="size-4" />
            {t("openLead")}
          </Link>
        )}
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          {canEdit && (
            <Button type="button" disabled={busy || !valid} onClick={save}>
              {t("save")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
