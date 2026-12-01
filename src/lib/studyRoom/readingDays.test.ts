import { describe, expect, it } from 'vitest'
import { readingDays, readLabel } from './readingDays'

// Local times (the day key is the local date the sitting ended).
const at = (d: number, h: number) => new Date(2026, 10, d, h, 0).toISOString()

describe('readingDays', () => {
  it('adds up the sittings of a day and keeps only days with 5 minutes or more', () => {
    const days = readingDays([
      { ended_at: at(24, 9), seconds: 120 },
      { ended_at: at(24, 20), seconds: 200 }, // 24th: 320 s in all
      { ended_at: at(25, 10), seconds: 240 }, // 25th: only 4 min
      { ended_at: at(26, 22), seconds: 1920 },
    ])
    expect([...days]).toEqual([
      ['2026-11-24', 320],
      ['2026-11-26', 1920],
    ])
  })
  it('skips sittings with no end or no time', () => {
    expect(readingDays([{ ended_at: null, seconds: 900 }, { ended_at: at(24, 9), seconds: 0 }]).size).toBe(0)
  })
})

describe('readLabel', () => {
  it('says how long she read', () => {
    expect(readLabel(1920)).toBe('Read 32 min')
    expect(readLabel(3900)).toBe('Read 1 h 5 min')
    expect(readLabel(7200)).toBe('Read 2 h')
  })
})
