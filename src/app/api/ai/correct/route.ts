import { NextResponse, after } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { CORRECTION_PROMPT, MAX_CORRECTION_CHARS, parseCorrection } from '@/lib/ai/correct'
import { generateReply } from '@/lib/ai/generate'
import { logAiUsage } from '@/lib/ai/usage'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError } from '@/lib/ai/types'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/**
 * POST /api/ai/correct  (agent+)
 *
 * Body: { text }
 * Returns: { text } — the same text with its writing errors fixed.
 *
 * Only the text goes to the provider: never the conversation, the
 * knowledge base or the account's own prompt.
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')

    const userLimit = checkRateLimit(`ai-correct:${userId}`, RATE_LIMITS.aiDraft)
    if (!userLimit.success) return rateLimitResponse(userLimit)
    const accountLimit = checkRateLimit(`ai-correct-acct:${accountId}`, RATE_LIMITS.aiDraftAccount)
    if (!accountLimit.success) return rateLimitResponse(accountLimit)

    const body = await request.json().catch(() => null)
    const original = typeof body?.text === 'string' ? body.text.trim() : ''
    if (!original || original.length > MAX_CORRECTION_CHARS) {
      return NextResponse.json(
        { error: t('ai.correctTextInvalid', { max: MAX_CORRECTION_CHARS }) },
        { status: 400 },
      )
    }

    const config = await loadAiConfig(accountId).catch((err) => {
      console.error('[ai/correct] loadAiConfig error:', err)
      throw new AiError(t('ai.storedKeyUndecryptable'), { code: 'key_decrypt_failed', status: 400 })
    })
    if (!config) {
      return NextResponse.json({ error: t('ai.notConfigured'), code: 'ai_not_configured' }, { status: 400 })
    }

    const { text: raw, usage } = await generateReply({
      config,
      systemPrompt: CORRECTION_PROMPT,
      messages: [{ role: 'user', content: `<text>\n${original}\n</text>` }],
    })

    after(async () => {
      try {
        await logAiUsage(supabaseAdmin(), {
          accountId,
          conversationId: null,
          mode: 'draft',
          provider: config.provider,
          model: config.model,
          usage,
        })
      } catch (logErr) {
        console.error('[ai/correct] usage log skipped:', logErr)
      }
    })

    const text = parseCorrection(original, raw)
    if (!text) return NextResponse.json({ error: t('ai.correctFailed') }, { status: 502 })
    return NextResponse.json({ text })
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
    }
    return toErrorResponse(err)
  }
}
