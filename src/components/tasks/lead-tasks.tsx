"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useCan } from "@/hooks/use-can";
import { fetchDealTasks, fetchTaskTypes, updateTask } from "@/lib/tasks/api";
import type { Task, TaskType } from "@/lib/tasks/tasks";
import { TaskCardBody } from "./task-card";
import { TaskDialog, type TaskPerson } from "./task-dialog";

/** Tasks of one lead, in a strip right above the chat box. */
export function LeadTasks({
  deal,
  people,
  creating,
  onCreatingChange,
}: {
  deal: { id: string; title: string };
  people: TaskPerson[];
  creating: boolean;
  onCreatingChange: (creating: boolean) => void;
}) {
  const t = useTranslations("Tasks");
  const supabase = createClient();
  const { accountId } = useAuth();
  const canEdit = useCan("send-messages");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [types, setTypes] = useState<TaskType[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [editing, setEditing] = useState<Task | null>(null);
  const [showDone, setShowDone] = useState(false);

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

  async function toggle(task: Task) {
    if (task.status === "open") return setEditing(task);
    try {
      await updateTask(supabase, task.id, { status: "open" });
      toast.success(t("toastReopened"));
      void load();
    } catch {
      toast.error(t("toastFailed"));
    }
  }

  const open = tasks.filter((x) => x.status === "open");
  const done = tasks.length - open.length;
  const shown = showDone ? tasks : open;

  return (
    <div className="px-3 pt-2">
      {shown.length > 0 && (
        <div className="mb-1.5 max-h-36 space-y-1.5 overflow-y-auto">
          {shown.map((task) => (
            <TaskCardBody
              key={task.id}
              // The lead is already on screen, so its name is not repeated.
              task={{ ...task, deal: null }}
              now={now}
              canEdit={canEdit}
              variant="card"
              showDate
              onOpen={() => setEditing(task)}
              onToggle={() => void toggle(task)}
            />
          ))}
        </div>
      )}
      <div className="flex items-center gap-3 text-xs">
        {open.length === 0 && <span className="inline-flex items-center gap-1.5 rounded-md border border-[#e4b248] bg-[#e4b248]/15 px-2.5 py-1 text-foreground">
          <Clock className="size-3.5 text-[#e4b248]" />
          {t("noneOpen")}
          {canEdit && (
            <button type="button" onClick={() => onCreatingChange(true)} className="font-medium underline hover:text-primary">
              {t("createOne")}
            </button>
          )}
        </span>}
        {done > 0 && (
          <button type="button" aria-expanded={showDone} onClick={() => setShowDone(!showDone)} className="text-muted-foreground hover:text-foreground">
            {t(showDone ? "hideDone" : "showDone", { count: done })}
          </button>
        )}
      </div>
      <TaskDialog
        open={creating || !!editing}
        onOpenChange={(isOpen) => {
          if (isOpen) return;
          setEditing(null);
          onCreatingChange(false);
        }}
        task={editing}
        draft={{ deal: { id: deal.id, title: deal.title } }}
        types={types}
        people={people}
        canEdit={canEdit}
        onChanged={() => void load()}
      />
    </div>
  );
}
