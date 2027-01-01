import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  claimed: null as { account_id: string } | null,
  saved: [] as { row: Record<string, unknown>; options: unknown }[],
}))

vi.mock('@/lib/auth/account', () => ({
  requireRole: vi.fn(async () => ({ accountId: 'acct-1', userId: 'user-1' })),
  toErrorResponse: (err: unknown) => {
    throw err
  },
}))
vi.mock('@/lib/whatsapp/encryption', () => ({ encrypt: (v: string) => `enc:${v}` }))
vi.mock('@/lib/ai/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => {
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'neq']) b[m] = () => b
      b.maybeSingle = async () => ({ data: db.claimed, error: null })
      b.upsert = async (row: Record<string, unknown>, options: unknown) => {
        db.saved.push({ row, options })
        return { error: null }
      }
      return b
    },
  }),
}))

import { GET, POST } from './route'

type Reply = { status?: number; body: unknown }
let calls: { url: string; method: string }[] = []
let meta: Record<string, Reply> = {}

const post = (body: unknown) =>
  POST(new Request('http://localhost/api/whatsapp/signup', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => {
  db.claimed = null
  db.saved = []
  calls = []
  meta = {
    'oauth/access_token': { body: { access_token: 'biz-token' } },
    debug_token: {
      body: { data: { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['900'] }] } },
    },
    '900/phone_numbers': { body: { data: [{ id: '55', display_phone_number: '+54 9 358 000' }] } },
    '55?fields=is_on_biz_app': { body: { is_on_biz_app: true } },
    '900/subscribed_apps': { body: { success: true } },
  }
  vi.stubEnv('META_APP_ID', '111')
  vi.stubEnv('META_SIGNUP_CONFIG_ID', '222')
  vi.stubEnv('META_APP_SECRET', 'shh,other-app')
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' })
      const key = Object.keys(meta).find((k) => url.includes(`/${k}`))
      if (!key) throw new Error(`unexpected call ${url}`)
      return new Response(JSON.stringify(meta[key].body), { status: meta[key].status ?? 200 })
    }),
  )
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('GET /api/whatsapp/signup', () => {
  it('gives the public ids, never the secret', async () => {
    const text = await (await GET()).text()
    expect(JSON.parse(text)).toEqual({ enabled: true, app_id: '111', config_id: '222' })
    expect(text).not.toContain('shh')
  })

  it('is off until the app is set up', async () => {
    vi.stubEnv('META_SIGNUP_CONFIG_ID', '')
    expect(await (await GET()).json()).toEqual({ enabled: false })
  })
})

describe('POST /api/whatsapp/signup', () => {
  it('connects a number that stays on the phone without registering it', async () => {
    const res = await post({ code: 'abc' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ success: true, on_phone: true })
    expect(db.saved).toHaveLength(1)
    const { row, options } = db.saved[0]
    expect(options).toEqual({ onConflict: 'account_id' })
    expect(row).toMatchObject({
      account_id: 'acct-1',
      phone_number_id: '55',
      waba_id: '900',
      access_token: 'enc:biz-token',
      status: 'connected',
    })
    expect(row.registered_at).toBeTruthy()
    expect(row).not.toHaveProperty('verify_token')
    expect(calls.some((c) => c.url.includes('/register'))).toBe(false)
    expect(calls.find((c) => c.url.includes('oauth'))?.url).toContain('client_secret=shh&code=abc')
  })

  it('leaves registered_at empty for a number that is not on the app', async () => {
    meta['55?fields=is_on_biz_app'] = { body: {} }
    await post({ code: 'abc' })
    expect(db.saved[0].row.registered_at).toBeNull()
  })

  it('ignores an account id the token cannot read when another one works', async () => {
    meta['901/phone_numbers'] = { status: 400, body: { error: { message: 'no', code: 100 } } }
    expect((await post({ code: 'abc', waba_id: '901' })).status).toBe(200)
    expect(db.saved[0].row.waba_id).toBe('900')
  })

  it('picks the number in use on the phone when there are several', async () => {
    meta['900/phone_numbers'] = { body: { data: [{ id: '54' }, { id: '55' }] } }
    meta['54?fields=is_on_biz_app'] = { body: { is_on_biz_app: false } }
    await post({ code: 'abc' })
    expect(db.saved[0].row.phone_number_id).toBe('55')
  })

  it.each([
    ['no code', {}, () => {}, 400],
    ['no number', { code: 'a' }, () => (meta['900/phone_numbers'] = { body: { data: [] } }), 400],
    ['an expired code', { code: 'a' }, () => (meta['oauth/access_token'] = { status: 400, body: { error: { message: 'expired', code: 100 } } }), 400],
    ['a number linked to another account', { code: 'a' }, () => (db.claimed = { account_id: 'acct-2' }), 409],
  ])('saves nothing with %s', async (_name, body, arrange, status) => {
    arrange()
    expect((await post(body)).status).toBe(status)
    expect(db.saved).toHaveLength(0)
  })
})
