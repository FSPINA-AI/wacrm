"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useCan } from "@/hooks/use-can";
import { fetchDealTasks, fetchTaskTypes, updateTask } from "@/lib/tasks/api";
import type { Task, TaskType } from "@/lib/tasks/tasks";
import { TaskCardBody } from "./task-card";
import { TaskDialog, type TaskPerson } from "./task-dialog";

/** Tasks of one lead, shown inside the lead form. */
export function LeadTasks({
  deal,
  people,
  onChanged,
}: {
  deal: { id: string; title: string };
  people: TaskPerson[];
  onChanged: () => void;
}) {
  const t = useTranslations("Tasks");
  const supabase = createClient();
  const { accountId } = useAuth();
  const canEdit = useCan("send-messages");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [types, setTypes] = useState<TaskType[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [dialog, setDialog] = useState<{ task: Task | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const rows = await fetchDealTasks(supabase, deal.id);
      setTasks([
        ...rows.filter((x) => x.status === "open"),
        ...rows.filter((x) => x.status === "done").reverse(),
      ]);
      setNow(new Date());
    } catch (error) {
      console.error("[lead-tasks]", error);
      toast.error(t("loadFailed"));
    }
  }, [supabase, deal.id, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (!accountId) return;
    fetchTaskTypes(supabase, accountId).then(setTypes, (e) => console.error("[lead-tasks]", e));
  }, [supabase, accountId]);

  const refresh = () => {
    void load();
    onChanged();
  };

  async function toggle(task: Task) {
    if (task.status === "open") return setDialog({ task });
    try {
      await updateTask(supabase, task.id, { status: "open" });
      toast.success(t("toastReopened"));
      refresh();
    } catch {
      toast.error(t("toastFailed"));
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("tasks")}</h3>
        {canEdit && (
          <button type="button" onClick={() => setDialog({ task: null })} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            <Plus className="size-3.5" />
            {t("newTask")}
          </button>
        )}
      </div>
      {tasks.length === 0 && <p className="text-xs text-muted-foreground">{t("noneInLead")}</p>}
      {tasks.map((task) => (
        <TaskCardBody
          key={task.id}
          // The lead is already on screen, so its name is not repeated.
          task={{ ...task, deal: null }}
          now={now}
          canEdit={canEdit}
          variant="card"
          showDate
          onOpen={() => setDialog({ task })}
          onToggle={() => void toggle(task)}
        />
      ))}
      <TaskDialog
        open={!!dialog}
        onOpenChange={(open) => !open && setDialog(null)}
        task={dialog?.task ?? null}
        draft={{ deal: { id: deal.id, title: deal.title } }}
        types={types}
        people={people}
        canEdit={canEdit}
        onChanged={refresh}
      />
    </section>
  );
}
