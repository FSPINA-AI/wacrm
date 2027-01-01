import { describe, expect, it } from 'vitest'
import { correctionMaxTokens, parseCorrection } from './correct'

describe('correctionMaxTokens', () => {
  it('grows with the text, so a long one is not cut off', () => {
    expect(correctionMaxTokens('hola')).toBe(1028)
    expect(correctionMaxTokens('a'.repeat(3000))).toBe(4024)
  })
})

describe('parseCorrection', () => {
  const original = 'hola juan como estas te paso la cotisacion mañana'

  it('returns the corrected text without the tags', () => {
    expect(parseCorrection(original, '<text>Hola, Juan, ¿cómo estás? Te paso la cotización mañana.</text>')).toBe(
      'Hola, Juan, ¿cómo estás? Te paso la cotización mañana.',
    )
  })

  it('accepts very short texts', () => {
    expect(parseCorrection('si', 'Sí.')).toBe('Sí.')
  })

  it('rejects an empty answer, a reply and a summary', () => {
    expect(parseCorrection(original, ' ')).toBeNull()
    expect(parseCorrection(original, 'Claro, te ayudo. '.repeat(12))).toBeNull()
    expect(parseCorrection(original, 'Hola.')).toBeNull()
  })
})
