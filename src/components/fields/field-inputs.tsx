"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  fetchFields,
  fetchValues,
  fieldChoices,
  saveValues,
  type FieldDef,
  type FieldEntity,
  type FieldValues,
} from "@/lib/fields/fields";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Field catalogue plus one record's values. `ownerId` null = not created yet. */
export function useEntityFields(entity: FieldEntity, ownerId: string | null, enabled: boolean) {
  const supabase = createClient();
  const { accountId } = useAuth();
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [saved, setSaved] = useState<FieldValues>({});
  const [values, setValues] = useState<FieldValues>({});
  // Saving before the stored values arrive could clear them, so it waits.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled || !accountId) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(false);
    setSaved({});
    setValues({});
    (async () => {
      try {
        const [f, v] = await Promise.all([
          fetchFields(supabase, entity, accountId),
          ownerId ? fetchValues(supabase, entity, ownerId) : {},
        ]);
        if (cancelled) return;
        setFields(f);
        setSaved(v);
        setValues(v);
        setReady(true);
      } catch (error) {
        console.error("[fields]", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, entity, ownerId, enabled, accountId]);

  const save = useCallback(
    async (id: string) => {
      if (!ready) return;
      await saveValues(supabase, entity, id, saved, values);
      setSaved(values);
    },
    [supabase, entity, ready, saved, values],
  );
  const setValue = useCallback(
    (id: string, value: string) => setValues((prev) => ({ ...prev, [id]: value })),
    [],
  );

  const reset = useCallback(() => setValues(saved), [saved]);
  const dirty = fields.some((f) => (values[f.id] ?? "") !== (saved[f.id] ?? ""));

  return { fields, values, setValue, save, ready, dirty, reset };
}

export function FieldInputs({
  idPrefix,
  fields,
  values,
  onChange,
  className,
}: {
  idPrefix: string;
  fields: FieldDef[];
  values: FieldValues;
  onChange: (id: string, value: string) => void;
  className?: string;
}) {
  const t = useTranslations("Fields");
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
      {fields.map((field) => {
        const id = `${idPrefix}-${field.id}`;
        const value = values[field.id] ?? "";
        const choices = fieldChoices(field);
        return (
          <div key={field.id} className="grid gap-1.5">
            <Label htmlFor={id} className="text-xs text-muted-foreground">
              {field.field_name}
            </Label>
            {field.field_type === "select" ? (
              <select
                id={id}
                value={value}
                onChange={(e) => onChange(field.id, e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                <option value="">{t("choose")}</option>
                {/* A value whose option was removed later stays visible. */}
                {[...new Set([...choices, ...(value ? [value] : [])])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                id={id}
                type={field.field_type === "number" || field.field_type === "date" ? field.field_type : "text"}
                step={field.field_type === "number" ? "any" : undefined}
                value={value}
                onChange={(e) => onChange(field.id, e.target.value)}
                className="h-9 border-border bg-muted text-foreground"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
