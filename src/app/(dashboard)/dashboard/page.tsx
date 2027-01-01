'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/use-auth'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/dashboard/skeleton'
import { OVERVIEW_RANGES, parseOverviewRange } from '@/lib/dashboard/overview'
import { loadLeadCounts, type LeadCounts } from '@/lib/dashboard/leads'

const POLL_MS = 60_000

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  )
}

/** Two numbers on purpose: leads that came in and leads closed. */
function Dashboard() {
  const t = useTranslations('Dashboard')
  const router = useRouter()
  const range = parseOverviewRange(useSearchParams().get('range'))
  const { accountId } = useAuth()
  const [loaded, setLoaded] = useState<{ range: number; counts: LeadCounts } | null>(null)
  const [failed, setFailed] = useState(false)
  const requestRef = useRef(0)

  const refresh = useCallback(async () => {
    if (!accountId) return
    const request = ++requestRef.current
    try {
      const counts = await loadLeadCounts(createClient(), accountId, range)
      if (request !== requestRef.current) return
      setLoaded({ range, counts })
      setFailed(false)
    } catch (err) {
      if (request !== requestRef.current) return
      console.error('[dashboard]', err)
      setFailed(true)
    }
  }, [accountId, range])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, POLL_MS)
    return () => window.clearInterval(tick)
  }, [refresh])

  const counts = loaded?.range === range ? loaded.counts : null

  return (
    <div className="space-y-4">
      <Tabs value={String(range)} onValueChange={(v) => router.replace(`/dashboard?range=${v}`, { scroll: false })}>
        <TabsList aria-label={t('overview.header.rangeLabel')}>
          {OVERVIEW_RANGES.map((r) => (
            <TabsTrigger key={r} value={String(r)} className="px-2.5 text-xs">
              {t(`overview.header.range.${r}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {failed && !counts ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-16">
          <p className="text-sm text-muted-foreground">{t('overview.loadFailed')}</p>
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            {t('overview.retry')}
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Count label={t('leads.entered')} value={counts?.entered} />
          <Count
            label={t('leads.closed')}
            value={counts && counts.won + counts.lost}
            detail={counts && t('leads.closedDetail', { won: counts.won, lost: counts.lost })}
          />
        </div>
      )}
    </div>
  )
}

function Count({ label, value, detail }: { label: string; value?: number | null; detail?: string | null }) {
  return (
    <Card className="gap-2 px-6">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      {value == null ? (
        <Skeleton className="h-12 w-20" />
      ) : (
        <p className="text-5xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      )}
      {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
    </Card>
  )
}
