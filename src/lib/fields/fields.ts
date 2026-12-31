import type { SupabaseClient } from '@supabase/supabase-js';

export type FieldEntity = 'contact' | 'lead';
export const FIELD_TYPES = ['text', 'number', 'date', 'select'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldDef {
  id: string;
  field_name: string;
  field_type: string;
  field_options?: Record<string, unknown> | null;
  position: number;
}

export type FieldValues = Record<string, string>;

/** Where each entity keeps its field catalogue and its values. */
export const FIELD_TABLES = {
  contact: { fields: 'custom_fields', values: 'contact_custom_values', owner: 'contact_id', field: 'custom_field_id' },
  lead: { fields: 'deal_fields', values: 'deal_field_values', owner: 'deal_id', field: 'field_id' },
} as const;

export function fieldChoices(field: Pick<FieldDef, 'field_options'>): string[] {
  const options = field.field_options?.options;
  return Array.isArray(options) ? options.filter((o): o is string => typeof o === 'string') : [];
}

export function parseChoices(text: string): string[] {
  return [...new Set(text.split(',').map((s) => s.trim()).filter(Boolean))];
}

/** Only what the user changed: untouched values are never rewritten. */
export function diffValues(before: FieldValues, after: FieldValues) {
  const changed: FieldValues = {};
  const cleared: string[] = [];
  for (const [id, raw] of Object.entries(after)) {
    const value = raw.trim();
    if (value === (before[id] ?? '')) continue;
    if (value) changed[id] = value;
    else cleared.push(id);
  }
  return { changed, cleared };
}

export async function fetchFields(db: SupabaseClient, entity: FieldEntity, accountId: string): Promise<FieldDef[]> {
  const { data, error } = await db
    .from(FIELD_TABLES[entity].fields)
    .select('*')
    .eq('account_id', accountId)
    .order('position')
    .order('field_name');
  if (error) throw new Error(error.message);
  return data as FieldDef[];
}

export async function fetchValues(db: SupabaseClient, entity: FieldEntity, ownerId: string): Promise<FieldValues> {
  const table = FIELD_TABLES[entity];
  const { data, error } = await db.from(table.values).select('*').eq(table.owner, ownerId);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data as Record<string, string>[]).map((r) => [r[table.field], r.value ?? '']));
}

export async function saveValues(
  db: SupabaseClient,
  entity: FieldEntity,
  ownerId: string,
  before: FieldValues,
  after: FieldValues
) {
  const table = FIELD_TABLES[entity];
  const { changed, cleared } = diffValues(before, after);
  const rows = Object.entries(changed).map(([id, value]) => ({ [table.owner]: ownerId, [table.field]: id, value }));
  if (rows.length) {
    const { error } = await db.from(table.values).upsert(rows, { onConflict: `${table.owner},${table.field}` });
    if (error) throw new Error(error.message);
  }
  if (cleared.length) {
    const { error } = await db.from(table.values).delete().eq(table.owner, ownerId).in(table.field, cleared);
    if (error) throw new Error(error.message);
  }
}
