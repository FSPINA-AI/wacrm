"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, ChevronDown, MoreHorizontal, Pencil, Pin, PinOff, StickyNote, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Profile } from "@/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LeadTasks } from "@/components/tasks/lead-tasks";

export interface LeadNote {
  id: string;
  body: string;
  created_at: string;
  pinned_at: string | null;
  user_id: string | null;
}

interface LeadActivity {
  deal: { id: string; title: string };
  people: Profile[];
  canEdit: boolean;
  tasksVersion: number;
  notes: LeadNote[];
  reload: () => Promise<void>;
}

const LeadActivityContext = createContext<LeadActivity | null>(null);

/** The lead around a chat, or null when the chat is shown on its own. */
export const useLeadActivity = () => useContext(LeadActivityContext);

/** Gives the chat inside it the notes and tasks of a lead. */
export function LeadActivityProvider({
  deal,
  people,
  canEdit,
  tasksVersion,
  children,
}: Omit<LeadActivity, "notes" | "reload"> & { children: ReactNode }) {
  const t = useTranslations("Lead");
  const supabase = createClient();
  const [notes, setNotes] = useState<LeadNote[]>([]);

  const reload = useCallback(async () => {
    const { data, error } = await supabase
      .from("deal_notes")
      .select("id, body, created_at, pinned_at, user_id")
      .eq("deal_id", deal.id)
      .order("created_at");
    if (error) toast.error(t("loadFailed"));
    else setNotes(data as LeadNote[]);
  }, [supabase, deal.id, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  const value = useMemo(
    () => ({ deal, people, canEdit, tasksVersion, notes, reload }),
    [deal, people, canEdit, tasksVersion, notes, reload],
  );
  return <LeadActivityContext.Provider value={value}>{children}</LeadActivityContext.Provider>;
}

export function LeadNoteCard({ note }: { note: LeadNote }) {
  const t = useTranslations("Lead");
  const locale = useLocale();
  const supabase = createClient();
  const lead = useLeadActivity();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const author = lead?.people.find((p) => p.user_id === note.user_id)?.full_name;

  async function change(patch: { body?: string; pinned_at?: string | null } | null) {
    if (busy) return;
    setBusy(true);
    const table = supabase.from("deal_notes");
    const { data, error } = await (patch ? table.update(patch) : table.delete()).eq("id", note.id).select("id");
    setBusy(false);
    if (error || !data.length) return void toast.error(t("saveFailed"));
    setEditing(null);
    await lead?.reload();
  }

  return (
    <div
      data-note={note.id}
      className={cn("flex items-start gap-2.5 rounded-lg border bg-card p-2.5 shadow-sm", note.pinned_at ? "border-amber-500" : "border-border")}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground">
        {note.pinned_at ? <Pin className="size-3.5 text-amber-500" /> : <StickyNote className="size-3.5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground">
          {new Date(note.created_at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          {author && ` · ${author}`}
        </p>
        {editing === null ? (
          <p className="whitespace-pre-wrap break-words text-sm text-foreground">{note.body}</p>
        ) : (
          <div className="mt-1 space-y-2">
            <Textarea
              autoFocus
              value={editing}
              maxLength={5000}
              aria-label={t("editNote")}
              onChange={(e) => setEditing(e.target.value)}
              className="min-h-9 border-border bg-muted py-1.5 text-foreground"
            />
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={!editing.trim() || busy} onClick={() => void change({ body: editing.trim() })}>
                {t("save")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        )}
        {confirming && (
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void change(null)}>
              {t("confirmDelete")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(false)}>
              {t("cancel")}
            </Button>
          </div>
        )}
      </div>
      {lead?.canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={t("noteOptions")} title={t("noteOptions")} className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40 border-border bg-popover">
            <DropdownMenuItem onClick={() => setEditing(note.body)}>
              <Pencil className="size-4" />
              {t("editNote")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void change({ pinned_at: note.pinned_at ? null : new Date().toISOString() })}>
              {note.pinned_at ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              {t(note.pinned_at ? "unpinNote" : "pinNote")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
              <Trash2 className="size-4" />
              {t("deleteNote")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Pinned notes, always in sight above the messages. */
export function LeadPinnedNotes() {
  const lead = useLeadActivity();
  const pinned = lead?.notes.filter((n) => n.pinned_at) ?? [];
  if (!pinned.length) return null;
  return (
    <div className="max-h-[35%] shrink-0 space-y-2 overflow-y-auto border-b border-border bg-background/80 px-4 py-2">
      {pinned.map((note) => (
        <LeadNoteCard key={note.id} note={note} />
      ))}
    </div>
  );
}

/**
 * Bottom of the chat inside a lead: pending tasks, and one box that writes a
 * message, a note or a task. Without a lead it is just the chat box; without
 * a chat box (`children`) there is no message to write.
 */
export function LeadComposer({ children }: { children?: ReactNode }) {
  const t = useTranslations("Lead");
  const supabase = createClient();
  const lead = useLeadActivity();
  const [picked, setMode] = useState<"chat" | "note">("chat");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  if (!lead) return children;
  const mode = children ? picked : "note";

  async function addNote() {
    if (!lead || !draft.trim() || busy) return;
    setBusy(true);
    const { error } = await supabase.from("deal_notes").insert({ deal_id: lead.deal.id, body: draft.trim() });
    setBusy(false);
    if (error) return void toast.error(t("saveFailed"));
    setDraft("");
    await lead.reload();
  }

  return (
    <div className="shrink-0 border-t border-border bg-card">
      <LeadTasks
        key={lead.tasksVersion}
        deal={lead.deal}
        people={lead.people}
        creating={creatingTask}
        onCreatingChange={setCreatingTask}
      />
      <div className="flex items-start">
        {lead.canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={t("writeMode")} title={t("writeMode")} className="mt-3 ml-3 flex h-9 shrink-0 items-center gap-1 rounded-md px-1.5 text-sm font-medium text-primary hover:bg-muted">
              {t(mode === "chat" ? "modeChat" : "modeNote")}
              <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-32 border-border bg-popover">
              {children && (
                <DropdownMenuItem onClick={() => setMode("chat")}>
                  {t("modeChat")}
                  {mode === "chat" && <Check className="ml-auto size-4" />}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setMode("note")}>
                {t("modeNote")}
                {mode === "note" && <Check className="ml-auto size-4" />}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setCreatingTask(true)}>{t("modeTask")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {/* Hidden, not removed: a half-written message survives a note. */}
        {children && (
          <div className={cn("min-w-0 flex-1 [&>*]:border-t-0", mode !== "chat" && "hidden")}>{children}</div>
        )}
        {mode === "note" && lead.canEdit && (
          <div className="flex min-w-0 flex-1 items-end gap-2 p-3">
            <Textarea
              value={draft}
              maxLength={5000}
              rows={1}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void addNote();
                }
              }}
              placeholder={t("notePlaceholder")}
              aria-label={t("notePlaceholder")}
              className="max-h-32 min-h-9 flex-1 border-amber-500/50 bg-amber-500/10 py-1.5 text-foreground"
            />
            <Button type="button" className="h-9" disabled={!draft.trim() || busy} onClick={() => void addNote()}>
              {t("addNote")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
