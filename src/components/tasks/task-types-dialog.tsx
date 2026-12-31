"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import type { TaskType } from "@/lib/tasks/tasks";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  types: TaskType[];
  onChanged: () => void;
}

export function TaskTypesDialog({ open, onOpenChange, types, onChanged }: Props) {
  const t = useTranslations("Tasks");
  const supabase = createClient();
  const { accountId } = useAuth();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#06b6d4");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  async function check(request: PromiseLike<{ error: { code?: string } | null; data: unknown[] | null }>) {
    const { error, data } = await request;
    if (error || !data?.length) {
      toast.error(t(error?.code === "23505" ? "typeDuplicate" : "toastFailed"));
      return false;
    }
    onChanged();
    return true;
  }

  async function add() {
    if (!name.trim() || !accountId) return;
    const position = Math.max(-1, ...types.map((x) => x.position)) + 1;
    const ok = await check(
      supabase.from("task_types").insert({ account_id: accountId, name: name.trim(), color, position }).select("id"),
    );
    if (ok) setName("");
  }

  const patch = (id: string, values: Partial<TaskType>) =>
    check(supabase.from("task_types").update(values).eq("id", id).select("id"));

  async function move(index: number, step: 1 | -1) {
    const order = [...types];
    const [moved] = order.splice(index, 1);
    order.splice(index + step, 0, moved);
    for (const [position, type] of order.entries())
      if (type.position !== position && !(await patch(type.id, { position }))) return;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-popover text-popover-foreground sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("manageTypes")}</DialogTitle>
        </DialogHeader>
        <ul className="space-y-2">
          {types.map((type, i) => (
            <li key={type.id} className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label={t("color")}
                defaultValue={type.color}
                onBlur={(e) => e.target.value !== type.color && patch(type.id, { color: e.target.value })}
                className="size-8 shrink-0 cursor-pointer rounded border border-border bg-transparent"
              />
              <Input
                key={type.name}
                defaultValue={type.name}
                maxLength={40}
                aria-label={t("typeName")}
                onBlur={async (e) => {
                  const input = e.target;
                  const next = input.value.trim();
                  if (next === type.name) return;
                  if (!next || !(await patch(type.id, { name: next }))) input.value = type.name;
                }}
                className="border-border bg-muted"
              />
              <Button size="icon" variant="ghost" disabled={i === 0} aria-label={t("moveUp")} onClick={() => move(i, -1)}>
                <ArrowUp className="size-4" />
              </Button>
              <Button size="icon" variant="ghost" disabled={i === types.length - 1} aria-label={t("moveDown")} onClick={() => move(i, 1)}>
                <ArrowDown className="size-4" />
              </Button>
              {confirmId === type.id ? (
                <Button size="sm" variant="destructive" onClick={() => check(supabase.from("task_types").delete().eq("id", type.id).select("id"))}>
                  {t("confirmDelete")}
                </Button>
              ) : (
                <Button size="icon" variant="ghost" aria-label={t("delete")} onClick={() => setConfirmId(type.id)}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{t("typesHint")}</p>
        <form
          className="flex items-center gap-1.5 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            type="color"
            aria-label={t("color")}
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="size-8 shrink-0 cursor-pointer rounded border border-border bg-transparent"
          />
          <Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={t("newType")} className="border-border bg-muted" />
          <Button type="submit" disabled={!name.trim()}>
            <Plus className="size-4" />
            {t("add")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
