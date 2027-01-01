import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import {
  exchangeSignupCode,
  getTokenWabaIds,
  isOnBusinessApp,
  listWabaPhoneNumbers,
  subscribeWabaToApp,
  type WabaPhoneNumber,
} from '@/lib/whatsapp/meta-api'
import { explainMetaError, metaErrorPayload, type MetaConnectStep } from '@/lib/whatsapp/meta-error-explain'
import { isNumericMetaId } from '@/lib/whatsapp/waba-pairing'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/** The Meta app behind the QR connection, or null while it isn't set up. */
function signupApp() {
  const appId = process.env.META_APP_ID?.trim()
  const configId = process.env.META_SIGNUP_CONFIG_ID?.trim()
  // META_APP_SECRET may list several apps; META_APP_ID's goes first.
  const appSecret = process.env.META_APP_SECRET?.split(',')[0]?.trim()
  return appId && configId && appSecret ? { appId, configId, appSecret } : null
}

/** GET /api/whatsapp/signup — the public ids the Meta popup needs. */
export async function GET() {
  try {
    await requireRole('admin')
    const app = signupApp()
    return NextResponse.json(app ? { enabled: true, app_id: app.appId, config_id: app.configId } : { enabled: false })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/whatsapp/signup  (admin+)
 *
 * Body: { code, waba_id?, phone_number_id? } — what Meta's Embedded Signup
 * popup returns. Turns the code into a token, finds the number it gives
 * access to and saves it as the account's WhatsApp connection.
 *
 * A number that stays on the WhatsApp Business app is never sent to
 * /register: Meta already registered it, and registering it again would take
 * it off the phone.
 */
export async function POST(request: Request) {
  let step: MetaConnectStep = 'exchange_code'
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin)
    if (!limit.success) return rateLimitResponse(limit)

    const app = signupApp()
    if (!app) return NextResponse.json({ error: t('whatsappConfig.signupNotReady') }, { status: 400 })

    const body = await request.json().catch(() => null)
    if (typeof body?.code !== 'string' || !body.code) {
      return NextResponse.json({ error: t('whatsappConfig.signupNoCode') }, { status: 400 })
    }

    let wabaId: string
    let number: WabaPhoneNumber
    let onPhone: boolean
    let accessToken: string
    try {
      accessToken = await exchangeSignupCode({ ...app, code: body.code })

      step = 'waba_phone_numbers'
      const ids = new Set<string>(isNumericMetaId(body.waba_id) ? [body.waba_id] : [])
      for (const id of await getTokenWabaIds({ ...app, accessToken })) ids.add(id)
      const found: { wabaId: string; number: WabaPhoneNumber }[] = []
      let listError: unknown = null
      for (const id of ids) {
        try {
          for (const n of await listWabaPhoneNumbers({ wabaId: id, accessToken })) {
            if (!found.some((f) => f.number.id === n.id)) found.push({ wabaId: id, number: n })
          }
        } catch (err) {
          listError = err
        }
      }
      if (found.length === 0 && listError) throw listError

      const checked = await Promise.all(
        found.map(async (f) => ({ ...f, onPhone: await isOnBusinessApp({ phoneNumberId: f.number.id, accessToken }) })),
      )
      const onPhoneOnly = checked.filter((f) => f.onPhone)
      const pick =
        checked.find((f) => f.number.id === body.phone_number_id) ??
        (checked.length === 1 ? checked[0] : onPhoneOnly.length === 1 ? onPhoneOnly[0] : undefined)
      if (!pick) {
        return NextResponse.json(
          { error: t(found.length ? 'whatsappConfig.signupManyNumbers' : 'whatsappConfig.signupNoNumber') },
          { status: 400 },
        )
      }
      ;({ wabaId, number, onPhone } = pick)
    } catch (err) {
      return metaFailure(err, step)
    }

    const db = supabaseAdmin()
    const { data: claimed, error: claimedError } = await db
      .from('whatsapp_config')
      .select('account_id')
      .eq('phone_number_id', number.id)
      .neq('account_id', accountId)
      .maybeSingle()
    if (claimedError) {
      console.error('[whatsapp/signup] ownership check failed:', claimedError)
      return NextResponse.json({ error: t('whatsappConfig.validateFailed') }, { status: 500 })
    }
    if (claimed) return NextResponse.json({ error: t('whatsappConfig.numberLinkedElsewhere') }, { status: 409 })

    try {
      await subscribeWabaToApp({ wabaId, accessToken })
    } catch (err) {
      return metaFailure(err, 'subscribe_waba')
    }

    const now = new Date().toISOString()
    // verify_token is left out on purpose: a saved one has to survive.
    const { error: saveError } = await db.from('whatsapp_config').upsert(
      {
        account_id: accountId,
        user_id: userId,
        phone_number_id: number.id,
        waba_id: wabaId,
        access_token: encrypt(accessToken),
        status: 'connected',
        connected_at: now,
        registered_at: onPhone ? now : null,
        subscribed_apps_at: now,
        last_registration_error: null,
        updated_at: now,
      },
      { onConflict: 'account_id' },
    )
    if (saveError) {
      console.error('[whatsapp/signup] save failed:', saveError)
      return NextResponse.json({ error: t('whatsappConfig.saveFailed') }, { status: 500 })
    }

    return NextResponse.json({ success: true, number: number.display_phone_number ?? null, on_phone: onPhone })
  } catch (err) {
    return toErrorResponse(err)
  }
}

function metaFailure(err: unknown, step: MetaConnectStep) {
  const explained = explainMetaError(err, step)
  console.error(`[whatsapp/signup] Meta ${step} failed:`, explained.metaMessage)
  return NextResponse.json(
    { error: explained.summary, meta: metaErrorPayload(explained) },
    { status: explained.httpStatus },
  )
}
