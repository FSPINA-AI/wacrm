"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useCan } from "@/hooks/use-can";
import { contactHandle } from "@/lib/whatsapp/wa-identity";
import type { Contact } from "@/types";
import { Button } from "@/components/ui/button";
import { LeadView } from "./lead-view";

interface LeadRow {
  id: string;
  title: string;
  status?: string;
}

/** The open chat next to the lead of its contact. Mount with `key={contact.id}`. */
export function InboxLead({
  contact,
  chat,
  onChanged,
}: {
  contact: Contact;
  chat: ReactNode;
  onChanged: () => void;
}) {
  const t = useTranslations("Lead");
  const supabase = createClient();
  const { accountId, defaultCurrency } = useAuth();
  const canEdit = useCan("send-messages");
  const [leads, setLeads] = useState<LeadRow[] | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("deals")
      .select("id, title, status")
      .eq("contact_id", contact.id)
      .order("created_at", { ascending: false });
    if (error) console.error("[inbox-lead]", error);
    const rows = (data ?? []) as LeadRow[];
    // The open lead is the one being worked on.
    const open = rows.find((d) => !d.status || d.status === "open");
    setLeads(rows);
    setLeadId((current) => (rows.some((d) => d.id === current) ? current : ((open ?? rows[0])?.id ?? null)));
  }, [supabase, contact.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function create() {
    if (!accountId || creating) return;
    setCreating(true);
    try {
      const [{ data: auth }, { data: pipeline }] = await Promise.all([
        supabase.auth.getSession(),
        supabase
          .from("pipelines")
          .select("id, pipeline_stages(id, position)")
          .eq("account_id", accountId)
          .order("created_at")
          .limit(1)
          .maybeSingle(),
      ]);
      const stage = [...(pipeline?.pipeline_stages ?? [])].sort((a, b) => a.position - b.position)[0];
      if (!auth.session || !pipeline || !stage) throw new Error("no pipeline");
      const { error } = await supabase.from("deals").insert({
        account_id: accountId,
        user_id: auth.session.user.id,
        contact_id: contact.id,
        pipeline_id: pipeline.id,
        stage_id: stage.id,
        title: contact.name || contactHandle(contact),
        value: 0,
        currency: defaultCurrency,
        status: "open",
      });
      if (error) throw error;
      await load();
      onChanged();
    } catch (error) {
      console.error("[inbox-lead] create", error);
      toast.error(t("saveFailed"));
    } finally {
      setCreating(false);
    }
  }

  if (!leads)
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );

  if (!leadId)
    return (
      <>
        <aside className="flex w-76 shrink-0 flex-col border-r border-border bg-card">
          <div className="bg-slate-800 p-4">
            <h2 className="break-words text-base font-semibold text-white">{contact.name || contactHandle(contact)}</h2>
          </div>
          <div className="space-y-3 p-4">
            <p className="text-sm text-muted-foreground">{t("noLead")}</p>
            {canEdit && (
              <Button type="button" onClick={() => void create()} disabled={creating} className="w-full">
                <Plus className="size-4" />
                {t("createLead")}
              </Button>
            )}
          </div>
        </aside>
        <div className="flex h-full min-w-0 flex-1">{chat}</div>
      </>
    );

  return (
    <LeadView
      key={`${leadId}-${version}`}
      id={leadId}
      chat={chat}
      onSaved={() => {
        void load();
        onChanged();
      }}
      onReload={() => {
        setVersion((v) => v + 1);
        void load();
        onChanged();
      }}
      switcher={
        leads.length > 1 && (
          <select
            aria-label={t("chooseLead")}
            value={leadId}
            onChange={(e) => setLeadId(e.target.value)}
            className="h-8 w-full rounded-md border border-white/20 bg-slate-900 px-2 text-xs text-white outline-none"
          >
            {leads.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
                {d.status === "won" ? ` · ${t("won")}` : d.status === "lost" ? ` · ${t("lost")}` : ""}
              </option>
            ))}
          </select>
        )
      }
    />
  );
}
