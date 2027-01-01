import type { SupabaseClient } from '@supabase/supabase-js'

export interface LeadCounts {
  entered: number
  won: number
  lost: number
}

/** First instant of the period: local midnight, today being day one. */
export function periodStart(days: number, now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
}

/** Leads that came in, and leads closed, since the start of the period. */
export async function loadLeadCounts(supabase: SupabaseClient, accountId: string, days: number): Promise<LeadCounts> {
  const since = periodStart(days).toISOString()
  const count = () => supabase.from('deals').select('id', { count: 'exact', head: true }).eq('account_id', accountId)
  const results = await Promise.all([
    count().gte('created_at', since),
    count().eq('status', 'won').gte('closed_at', since),
    count().eq('status', 'lost').gte('closed_at', since),
  ])
  for (const { error } of results) if (error) throw error
  const [entered, won, lost] = results.map((r) => r.count ?? 0)
  return { entered, won, lost }
}
