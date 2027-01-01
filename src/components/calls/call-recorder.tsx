"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Circle, Loader2, Pause, Play, Square } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useCan } from "@/hooks/use-can";
import { fetchDealTasks, updateTask } from "@/lib/tasks/api";
import type { Task } from "@/lib/tasks/tasks";
import {
  fetchDealCalls,
  formatSeconds,
  recorder,
  RECORDER_LINK,
  signedAudioUrl,
  taskForCall,
  updateCallOutcome,
  uploadRecording,
  type DealCall,
  type LocalRecording,
} from "@/lib/calls/recorder";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Phase = "connecting" | "offline" | "ready" | "recording" | "busyElsewhere" | "saving";
const NO_CHECKS = { atendida: false, presentacion: false, cierre: false };

/** Record a call from the lead and keep it there, with its outcome. */
export function CallRecorder({ deal, onTaskDone }: { deal: { id: string; title: string }; onTaskDone: () => void }) {
  const t = useTranslations("Calls");
  const supabase = createClient();
  const { accountId } = useAuth();
  const canEdit = useCan("send-messages");
  const [phase, setPhase] = useState<Phase>("connecting");
  const [other, setOther] = useState("");
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [checks, setChecks] = useState(NO_CHECKS);
  const [pending, setPending] = useState<LocalRecording[]>([]);
  const [task, setTask] = useState<Task | null>(null);
  const [completeTask, setCompleteTask] = useState(true);
  const [calls, setCalls] = useState<DealCall[]>([]);
  const clock = useRef({ base: 0, since: 0 });

  const loadCalls = useCallback(async () => {
    try {
      setCalls(await fetchDealCalls(supabase, deal.id));
    } catch (error) {
      console.error("[calls]", error);
      toast.error(t("loadFailed"));
    }
  }, [supabase, deal.id, t]);

  const loadTask = useCallback(async () => {
    try {
      setTask(taskForCall(await fetchDealTasks(supabase, deal.id), new Date()));
    } catch (error) {
      console.error("[calls]", error);
    }
  }, [supabase, deal.id]);

  const startClock = (base: number) => {
    clock.current = { base, since: Date.now() };
    setSeconds(base);
  };

  const connect = useCallback(async () => {
    setPhase("connecting");
    try {
      const s = await recorder.status(deal.id);
      setPending(s.pendientes);
      if (!s.grabando) return setPhase("ready");
      if (s.lead_id !== deal.id) {
        setOther(s.nombre ?? "");
        return setPhase("busyElsewhere");
      }
      // The lead was closed or the page reloaded with the call running.
      startClock(s.segundos ?? 0);
      setPaused(!!s.pausada);
      setPhase("recording");
    } catch {
      setPhase("offline");
    }
  }, [deal.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCalls();
    if (!canEdit) return;
    void loadTask();
    void connect();
  }, [loadCalls, loadTask, connect, canEdit]);

  useEffect(() => {
    if (phase !== "recording" || paused) return;
    const id = setInterval(() => setSeconds(clock.current.base + (Date.now() - clock.current.since) / 1000), 500);
    return () => clearInterval(id);
  }, [phase, paused]);

  async function start() {
    setPhase("saving");
    try {
      await recorder.start(deal.id, deal.title);
      setChecks(NO_CHECKS);
      setCompleteTask(true);
      setPaused(false);
      startClock(0);
      setPhase("recording");
      void loadTask();
    } catch (error) {
      toast.error(t("startFailed"), { description: (error as Error).message });
      void connect();
    }
  }

  async function togglePause() {
    try {
      const res = await (paused ? recorder.resume() : recorder.pause());
      startClock((await res.json()).segundos);
      setPaused(!paused);
    } catch {
      void connect();
    }
  }

  async function upload(rec: LocalRecording) {
    if (!accountId) return false;
    try {
      await uploadRecording(supabase, accountId, rec);
      return true;
    } catch (error) {
      console.error("[calls] upload", error);
      toast.error(t("uploadFailed"));
      return false;
    }
  }

  async function stop() {
    const doneTask = completeTask ? task : null;
    setPhase("saving");
    try {
      // A presentation or a close implies the client picked up.
      const answered = checks.atendida || checks.presentacion || checks.cierre;
      const rec = await recorder.stop({ ...checks, atendida: answered });
      for (const warning of rec.avisos)
        toast.warning(t(warning === "microfono_mudo" ? "micSilent" : "clientSilent"));
      if (await upload(rec)) toast.success(t("saved"));
      if (doneTask) {
        const result = checks.cierre ? "closed" : checks.presentacion ? "presented" : answered ? "answered" : "notAnswered";
        await updateTask(supabase, doneTask.id, { status: "done", result: t("taskResult", { result: t(result) }) });
        onTaskDone();
      }
    } catch (error) {
      toast.error(t("stopFailed"), { description: (error as Error).message });
    }
    void loadCalls();
    void loadTask();
    void connect();
  }

  async function retry() {
    setPhase("saving");
    for (const rec of pending) if (!(await upload(rec))) break;
    void loadCalls();
    void connect();
  }

  const check = (key: keyof typeof NO_CHECKS, label: string) => (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted px-3 py-2 text-sm font-medium text-foreground">
      <input
        type="checkbox"
        checked={checks[key]}
        onChange={(e) => {
              setChecks({ ...checks, [key]: e.target.checked });
        }}
        className="size-4 accent-primary"
      />
      {label}
    </label>
  );

  return (
    <section className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
      <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("title")}</h3>

      {canEdit && (
        <>
          {(phase === "connecting" || phase === "saving") && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t(phase)}
            </p>
          )}
          {phase === "offline" && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{t("offline")}</p>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={() => void connect()}>
                  {t("connect")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    window.open(RECORDER_LINK, "_self");
                    setTimeout(() => void connect(), 4000);
                  }}
                >
                  {t("open")}
                </Button>
              </div>
            </div>
          )}
          {phase === "busyElsewhere" && (
            <p className="text-sm text-amber-600 dark:text-amber-400">{t("otherLead", { name: other })}</p>
          )}
          {phase === "ready" && (
            <Button type="button" onClick={() => void start()} className="w-full bg-red-700 text-white hover:bg-red-800">
              <Circle className="size-3 fill-current" />
              {t("record")}
            </Button>
          )}
          {phase === "ready" && pending.length > 0 && (
            <button type="button" onClick={() => void retry()} className="text-xs font-medium text-amber-600 underline dark:text-amber-400">
              {t("pending", { count: pending.length })}
            </button>
          )}
          {phase === "recording" && (
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-foreground">{formatSeconds(seconds)}</span>
                <span className="text-sm text-red-500">{paused ? t("paused") : t("recording")}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => void togglePause()}>
                  {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                  {paused ? t("resume") : t("pause")}
                </Button>
                <Button type="button" onClick={() => void stop()} className="bg-red-700 text-white hover:bg-red-800">
                  <Square className="size-3.5 fill-current" />
                  {t("stop")}
                </Button>
              </div>
              {check("atendida", t("answered"))}
              {check("presentacion", t("presented"))}
              {check("cierre", t("closed"))}
              {task && (
                <label className="flex cursor-pointer items-center gap-2 px-1 text-xs text-muted-foreground">
                  <input type="checkbox" checked={completeTask} onChange={(e) => setCompleteTask(e.target.checked)} className="accent-primary" />
                  {t("completeTask", { task: [task.type?.name, task.title].filter(Boolean).join(": ") })}
                </label>
              )}
            </div>
          )}
        </>
      )}

      {calls.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="space-y-2">
          {calls.map((c) => (
            <CallRow key={c.id} call={c} canEdit={canEdit} onChanged={() => void loadCalls()} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CallRow({ call, canEdit, onChanged }: { call: DealCall; canEdit: boolean; onChanged: () => void }) {
  const t = useTranslations("Calls");
  const locale = useLocale();
  const supabase = createClient();
  const [url, setUrl] = useState<string | null>(null);

  async function listen() {
    try {
      setUrl(await signedAudioUrl(supabase, call.audio_path));
    } catch {
      toast.error(t("playFailed"));
    }
  }

  /** The outcome can be corrected after the call. */
  async function toggle(key: "answered" | "presented" | "closed") {
    const on = !call[key];
    const next = { answered: call.answered, presented: call.presented, closed: call.closed, [key]: on };
    if (key === "answered" && !on) next.presented = next.closed = false;
    if (key !== "answered" && on) next.answered = true;
    try {
      await updateCallOutcome(supabase, call.id, next);
      onChanged();
    } catch {
      toast.error(t("updateFailed"));
    }
  }

  return (
    <li className="rounded-lg border border-border bg-card p-2 text-xs">
      <div className="flex items-center gap-2">
        {!url && (
          <button type="button" onClick={() => void listen()} aria-label={t("listen")} title={t("listen")} className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Play className="size-3.5 fill-current" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-medium text-foreground">
            {new Date(call.started_at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            {" · "}
            {formatSeconds(call.duration_seconds)}
          </div>
          {!call.answered && <div className="text-muted-foreground">{t("notAnswered")}</div>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {(["answered", "presented", "closed"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={call[key]}
            disabled={!canEdit}
            onClick={() => void toggle(key)}
            className={cn(
              "rounded-md border px-2 py-1 font-medium",
              call[key] ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {url && <audio controls autoPlay src={url} className="mt-2 h-9 w-full" />}
    </li>
  );
}
