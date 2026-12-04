import { describe, expect, it } from 'vitest'
import { CONVERSATION_CHARS_PER_SECOND, pacedLength } from './paced-text'

describe('pacedLength', () => {
  it('exposes a human conversational default rate', () => {
    expect(CONVERSATION_CHARS_PER_SECOND).toBe(14)
  })

  it('reveals nothing at time zero', () => {
    expect(pacedLength(0, 100)).toBe(0)
  })

  it('floors partial characters at the default rate', () => {
    expect(pacedLength(1000, 100)).toBe(14)
    expect(pacedLength(500, 100)).toBe(7)
    expect(pacedLength(100, 100)).toBe(1)
    expect(pacedLength(70, 100)).toBe(0)
  })

  it('clamps to the total length', () => {
    expect(pacedLength(60_000, 40)).toBe(40)
    expect(pacedLength(1000, 5)).toBe(5)
  })

  it('clamps negative or invalid elapsed time to zero', () => {
    expect(pacedLength(-500, 100)).toBe(0)
    expect(pacedLength(Number.NaN, 100)).toBe(0)
  })

  it('returns zero for an empty text', () => {
    expect(pacedLength(5000, 0)).toBe(0)
  })

  it('honours a custom rate', () => {
    expect(pacedLength(1000, 100, 30)).toBe(30)
    expect(pacedLength(2000, 100, 10)).toBe(20)
  })

  it('is monotonic in elapsed time', () => {
    let prev = 0
    for (let ms = 0; ms <= 5000; ms += 37) {
      const n = pacedLength(ms, 60)
      expect(n).toBeGreaterThanOrEqual(prev)
      prev = n
    }
  })
})
