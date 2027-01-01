import { describe, expect, it } from 'vitest'
import { parseCorrection } from './correct'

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
