import type { SupabaseClient } from '@supabase/supabase-js';
import { bucketOf, type Task } from '@/lib/tasks/tasks';

/**
 * Client of the recorder that runs on the seller's PC. A browser cannot
 * capture the other side of a phone call, so a small local service records
 * microphone + speakers; the page then uploads the file with the user's own
 * session, which keeps credentials off that service.
 */
const BASE = 'http://127.0.0.1:8766';
export const RECORDER_LINK = 'wacrmcall://abrir';
const BUCKET = 'call-recordings';

export interface LocalRecording {
  archivo: string;
  lead_id: string;
  inicio: string;
  segundos: number;
  atendida: boolean;
  presentacion: boolean;
  cierre: boolean;
  avisos: string[];
}

export interface RecorderStatus {
  grabando: boolean;
  pausada?: boolean;
  segundos?: number;
  lead_id?: string;
  nombre?: string;
  pendientes: LocalRecording[];
}

export interface DealCall {
  id: string;
  started_at: string;
  duration_seconds: number;
  answered: boolean;
  presented: boolean;
  closed: boolean;
  audio_path: string;
}

async function call(path: string, body?: unknown, timeout = 8000): Promise<Response> {
  const init: RequestInit & { targetAddressSpace: string } = {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(timeout),
    // Chrome only lets an https page reach 127.0.0.1 when it asks for it
    // explicitly; it then prompts the user once.
    targetAddressSpace: 'loopback',
  };
  const res = await fetch(BASE + path, init);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
  return res;
}

export const recorder = {
  status: async (leadId: string): Promise<RecorderStatus> => (await call(`/estado?lead_id=${leadId}`)).json(),
  start: (leadId: string, name: string) => call('/iniciar', { lead_id: leadId, nombre: name }, 15000),
  pause: () => call('/pausar', {}),
  resume: () => call('/reanudar', {}),
  // Mixing a long call takes a while.
  stop: async (checks: Pick<LocalRecording, 'atendida' | 'presentacion' | 'cierre'>): Promise<LocalRecording> =>
    (await call('/terminar', checks, 180000)).json(),
};

export function formatSeconds(total: number) {
  const s = Math.max(0, Math.floor(total));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Uploads a finished recording. Safe to retry: same file, same row. */
export async function uploadRecording(db: SupabaseClient, accountId: string, rec: LocalRecording) {
  const audio = await (await call(`/audio?archivo=${rec.archivo}`, undefined, 60000)).blob();
  const path = `account-${accountId}/${rec.lead_id}/${rec.archivo}`;
  const up = await db.storage.from(BUCKET).upload(path, audio, { contentType: 'audio/mpeg', upsert: true });
  if (up.error) throw new Error(up.error.message);
  const { error } = await db.from('deal_calls').upsert(
    {
      account_id: accountId,
      deal_id: rec.lead_id,
      started_at: rec.inicio,
      duration_seconds: rec.segundos,
      answered: rec.atendida,
      presented: rec.presentacion,
      closed: rec.cierre,
      audio_path: path,
    },
    { onConflict: 'audio_path' }
  );
  if (error) throw new Error(error.message);
  await call('/subida', { archivo: rec.archivo });
}

export async function fetchDealCalls(db: SupabaseClient, dealId: string): Promise<DealCall[]> {
  const { data, error } = await db
    .from('deal_calls')
    .select('id, started_at, duration_seconds, answered, presented, closed, audio_path')
    .eq('deal_id', dealId)
    .order('started_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data as DealCall[];
}

export async function updateCallOutcome(
  db: SupabaseClient,
  id: string,
  outcome: Pick<DealCall, 'answered' | 'presented' | 'closed'>
) {
  const { data, error } = await db.from('deal_calls').update(outcome).eq('id', id).select('id');
  if (error || !data?.length) throw new Error(error?.message ?? 'call not updated');
}

export async function signedAudioUrl(db: SupabaseClient, path: string) {
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

/** The task a call made now would fulfil: the oldest one due today or overdue. */
export function taskForCall(tasks: Task[], now: Date): Task | null {
  const due = tasks
    .filter((t) => t.status === 'open' && ['overdue', 'today'].includes(bucketOf(t, now)))
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
  return due[0] ?? null;
}
