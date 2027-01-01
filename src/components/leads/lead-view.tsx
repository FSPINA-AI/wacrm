"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CURRENCIES } from "@/lib/currency";
import { isUniqueViolation } from "@/lib/contacts/dedupe";
import { parseInternationalPhone } from "@/lib/whatsapp/phone-utils";
import { useCan } from "@/hooks/use-can";
import type { Contact, Deal, PipelineStage, Profile } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldInputs, useEntityFields } from "@/components/fields/field-inputs";
import { DealForm } from "@/components/pipelines/deal-form";
import { LeadTasks } from "@/components/tasks/lead-tasks";
import { CallRecorder } from "@/components/calls/call-recorder";
import { StagePicker } from "./stage-picker";
import { LeadNotes } from "./lead-notes";
import { LeadChat } from "./lead-chat";

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary";

/** Editable values of the left column, all as text. */
function toDraft(deal: Deal) {
  return {
    // A stage id, or "won" / "lost".
    stage: deal.status === "won" || deal.status === "lost" ? deal.status : deal.stage_id,
    title: deal.title,
    value: String(deal.value ?? ""),
    currency: deal.currency ?? "ARS",
    assigned_to: deal.assigned_to ?? "",
    expected_close_date: deal.expected_close_date ?? "",
    notes: deal.notes ?? "",
    name: deal.contact?.name ?? "",
    phone: deal.contact?.phone ?? "",
    email: deal.contact?.email ?? "",
  };
}
type Draft = ReturnType<typeof toDraft>;

/** Full lead page: data on the left, chat in the middle, calls on the right. */
export function LeadView({ id, onReload }: { id: string; onReload: () => void }) {
  const t = useTranslations("Lead");
  const tForm = useTranslations("Pipelines.form");
  const tFields = useTranslations("Fields");
  const router = useRouter();
  const supabase = createClient();
  const canEdit = useCan("send-messages");
  const [deal, setDeal] = useState<Deal | null>(null);
  const [missing, setMissing] = useState(false);
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  // Remounts the task list when a call completes one of its tasks.
  const [tasksVersion, setTasksVersion] = useState(0);

  const contact = (deal?.contact as Contact | undefined) ?? null;
  const leadFields = useEntityFields("lead", id, true);
  const contactFields = useEntityFields("contact", contact?.id ?? null, !!contact);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("deals").select("*, contact:contacts(*)").eq("id", id).maybeSingle();
    if (error || !data) return setMissing(true);
    const row = data as Deal;
    const [s, p] = await Promise.all([
      supabase.from("pipeline_stages").select("*").eq("pipeline_id", row.pipeline_id).order("position"),
      supabase.from("profiles").select("*").eq("account_id", data.account_id).order("full_name"),
    ]);
    setStages((s.data ?? []) as PipelineStage[]);
    setProfiles((p.data ?? []) as Profile[]);
    setDeal(row);
    setDraft(toDraft(row));
  }, [supabase, id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (missing)
    return (
      <div className="space-y-3 py-16 text-center">
        <p className="text-sm text-muted-foreground">{t("notFound")}</p>
        <Link href="/pipelines" className="text-sm font-medium text-primary hover:underline">
          {t("back")}
        </Link>
      </div>
    );
  if (!deal || !draft)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );

  const saved = toDraft(deal);
  const changed = (keys: (keyof Draft)[]) => keys.some((k) => draft[k] !== saved[k]);
  const contactChanged = changed(["name", "phone", "email"]);
  const dealChanged = changed(["stage", "title", "value", "currency", "assigned_to", "expected_close_date", "notes"]);
  const dirty = dealChanged || contactChanged || leadFields.dirty || contactFields.dirty;
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value });

  async function save() {
    if (!deal || !draft) return;
    if (!draft.title.trim()) return void toast.error(t("titleRequired"));
    if (contact && draft.phone !== saved.phone && !parseInternationalPhone(draft.phone))
      return void toast.error(t("phoneInvalid"));
    setSaving(true);
    try {
      if (contact && contactChanged) {
        const { data, error } = await supabase
          .from("contacts")
          .update({
            name: draft.name.trim() || null,
            phone: draft.phone.trim(),
            email: draft.email.trim() || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", contact.id)
          .select("id");
        if (error) throw error;
        if (!data.length) throw new Error("contact not updated");
      }
      if (dealChanged) {
        const { data, error } = await supabase
          .from("deals")
          .update({
            ...(draft.stage === saved.stage
              ? {}
              : draft.stage === "won" || draft.stage === "lost"
                ? { status: draft.stage }
                : { status: "open", stage_id: draft.stage }),
            title: draft.title.trim(),
            value: parseFloat(draft.value) || 0,
            currency: draft.currency,
            assigned_to: draft.assigned_to || null,
            expected_close_date: draft.expected_close_date || null,
            notes: draft.notes.trim() || null,
          })
          .eq("id", id)
          .select("id");
        if (error) throw error;
        if (!data.length) throw new Error("lead not updated");
      }
      await leadFields.save(id);
      if (contact) await contactFields.save(contact.id);
      toast.success(t("saved"));
      await load();
    } catch (error) {
      console.error("[lead] save", error);
      toast.error(t(isUniqueViolation(error) ? "phoneTaken" : "saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setDraft(saved);
    leadFields.reset();
    contactFields.reset();
  }

  const field = (key: keyof Draft, label: string, type = "text") => (
    <div className="grid gap-1.5">
      <Label htmlFor={`lead-${key}`} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input id={`lead-${key}`} type={type} value={draft[key]} onChange={set(key)} className="h-9 border-border bg-muted text-foreground" />
    </div>
  );
  const heading = "text-xs font-medium uppercase tracking-wider text-muted-foreground";

  return (
    <div className="-m-4 flex flex-col sm:-m-6 lg:h-[calc(100dvh-3.5rem)] lg:overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2">
        <Link href="/pipelines" aria-label={t("back")} title={t("back")} className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft className="size-4" />
        </Link>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{deal.title}</h2>
        {canEdit && (
          <Button type="button" size="icon" variant="ghost" disabled={dirty} aria-label={t("more")} title={t("more")} onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" />
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 lg:grid lg:grid-cols-[19rem_minmax(0,1fr)_17rem]">
        <aside className="flex min-h-0 flex-col border-r border-border bg-card">
          <fieldset disabled={!canEdit || saving} className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
            <StagePicker
              stages={stages}
              stageId={deal.stage_id}
              value={draft.stage}
              disabled={!canEdit || saving}
              onChange={(stage) => setDraft({ ...draft, stage })}
            />
            <section className="space-y-3">
              <h3 className={heading}>{tFields("leadData")}</h3>
              {field("title", tForm("title"))}
              <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                {field("value", tForm("value"), "number")}
                <div className="grid gap-1.5">
                  <Label htmlFor="lead-currency" className="text-xs text-muted-foreground">
                    {tForm("currency")}
                  </Label>
                  <select id="lead-currency" value={draft.currency} onChange={set("currency")} className={SELECT_CLASS}>
                    {[...new Set([...CURRENCIES.map((c) => c.code), draft.currency])].map((code) => (
                      <option key={code}>{code}</option>
                    ))}
                  </select>
                </div>
              </div>
              <FieldInputs idPrefix="lead" fields={leadFields.fields} values={leadFields.values} onChange={leadFields.setValue} className="sm:grid-cols-1" />
              <div className="grid gap-1.5">
                <Label htmlFor="lead-assignee" className="text-xs text-muted-foreground">
                  {tForm("assignedTo")}
                </Label>
                <select id="lead-assignee" value={draft.assigned_to} onChange={set("assigned_to")} className={SELECT_CLASS}>
                  <option value="">{tForm("unassigned")}</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name || p.email}
                    </option>
                  ))}
                </select>
              </div>
              {field("expected_close_date", tForm("expectedCloseDate"), "date")}
              <div className="grid gap-1.5">
                <Label htmlFor="lead-notes" className="text-xs text-muted-foreground">
                  {t("description")}
                </Label>
                <Textarea id="lead-notes" value={draft.notes} onChange={set("notes")} className="min-h-16 border-border bg-muted text-foreground" />
              </div>
            </section>

            <section className="space-y-3 border-t border-border pt-4">
              <h3 className={heading}>{tFields("contactData")}</h3>
              {contact ? (
                <>
                  {field("name", t("name"))}
                  {field("phone", t("phone"), "tel")}
                  {field("email", t("email"), "email")}
                  <FieldInputs idPrefix="contact" fields={contactFields.fields} values={contactFields.values} onChange={contactFields.setValue} className="sm:grid-cols-1" />
                </>
              ) : (
                <p className="text-xs text-muted-foreground">{t("noContact")}</p>
              )}
            </section>
          </fieldset>
          {dirty && canEdit && (
            <div className="sticky bottom-0 flex gap-2 border-t border-border bg-card p-3">
              <Button type="button" onClick={() => void save()} disabled={saving} className="flex-1">
                {saving ? tForm("saving") : tForm("saveChanges")}
              </Button>
              <Button type="button" variant="outline" onClick={discard} disabled={saving}>
                {tForm("cancel")}
              </Button>
            </div>
          )}
        </aside>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="shrink-0 space-y-2 overflow-y-auto border-b border-border p-3 lg:max-h-[45%]">
            <LeadNotes dealId={id} canEdit={canEdit} />
            <LeadTasks key={tasksVersion} deal={deal} people={profiles} onChanged={() => {}} />
          </div>
          <div className="h-[70vh] min-h-0 lg:h-auto lg:flex-1 [&>*]:h-full">
            <LeadChat key={contact?.id ?? "none"} contact={contact} />
          </div>
        </div>

        <aside className="min-h-0 overflow-y-auto border-l border-border bg-card p-3">
          <CallRecorder deal={deal} onTaskDone={() => setTasksVersion((v) => v + 1)} />
        </aside>
      </div>

      <DealForm
        open={editOpen}
        onOpenChange={setEditOpen}
        deal={deal}
        pipelineId={deal.pipeline_id}
        stages={stages}
        onSaved={async () => {
          const { data } = await supabase.from("deals").select("id").eq("id", id).maybeSingle();
          if (data) onReload();
          else router.push("/pipelines");
        }}
      />
    </div>
  );
}
