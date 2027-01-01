"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface Note {
  id: string;
  body: string;
  created_at: string;
}

export function LeadNotes({ dealId, canEdit }: { dealId: string; canEdit: boolean }) {
  const t = useTranslations("Lead");
  const locale = useLocale();
  const supabase = createClient();
  const [notes, setNotes] = useState<Note[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("deal_notes")
      .select("id, body, created_at")
      .eq("deal_id", dealId)
      .order("created_at", { ascending: false });
    if (error) toast.error(t("loadFailed"));
    else setNotes(data as Note[]);
  }, [supabase, dealId, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function add() {
    if (!draft.trim() || busy) return;
    setBusy(true);
    const { error } = await supabase.from("deal_notes").insert({ deal_id: dealId, body: draft.trim() });
    setBusy(false);
    if (error) return void toast.error(t("saveFailed"));
    setDraft("");
    void load();
  }

  async function remove(id: string) {
    setConfirmId(null);
    const { error } = await supabase.from("deal_notes").delete().eq("id", id);
    if (error) toast.error(t("saveFailed"));
    void load();
  }

  return (
    <section className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("notes")}</h3>
      {canEdit && (
        <div className="flex items-start gap-2">
          <Textarea
            value={draft}
            maxLength={5000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void add();
            }}
            placeholder={t("notePlaceholder")}
            aria-label={t("notePlaceholder")}
            className="min-h-9 flex-1 border-border bg-muted py-1.5 text-foreground"
          />
          <Button type="button" size="sm" disabled={!draft.trim() || busy} onClick={() => void add()}>
            {t("addNote")}
          </Button>
        </div>
      )}
      {notes.map((note) => (
        <div key={note.id} className="group flex items-start gap-2 rounded-md border-l-2 border-amber-500 bg-amber-500/10 px-2.5 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="whitespace-pre-wrap break-words text-sm text-foreground">{note.body}</p>
            <p className="text-[11px] text-muted-foreground">
              {new Date(note.created_at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
          {canEdit &&
            (confirmId === note.id ? (
              <button type="button" onClick={() => void remove(note.id)} className="text-xs font-medium text-red-500">
                {t("confirmDelete")}
              </button>
            ) : (
              <button type="button" aria-label={t("deleteNote")} title={t("deleteNote")} onClick={() => setConfirmId(note.id)} className="text-muted-foreground hover:text-red-500">
                <Trash2 className="size-3.5" />
              </button>
            ))}
        </div>
      ))}
    </section>
  );
}
