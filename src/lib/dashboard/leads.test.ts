import { describe, expect, it } from 'vitest'
import { periodStart } from './leads'

describe('periodStart', () => {
  const now = new Date(2027, 0, 3, 15, 30)

  it('starts today at midnight', () => {
    expect(periodStart(1, now)).toEqual(new Date(2027, 0, 3))
  })

  it('counts today as the last of the seven days, across months', () => {
    expect(periodStart(7, now)).toEqual(new Date(2026, 11, 28))
  })
})
