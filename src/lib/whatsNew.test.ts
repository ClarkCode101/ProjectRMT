import { describe, expect, it, vi } from 'vitest'
import { hasNewTag, newsPushMessage, seenIds, unseenNews } from './whatsNew'

vi.mock('./supabase', () => ({ supabase: {} }))

const news = [
  { id: 'b', date: '2026-12-01', title: 'B', line: '', points: [], to: '/study', cta: '', picture: 'study-room' as const },
  { id: 'a', date: '2026-11-01', title: 'A', line: '', points: [], to: '/plan', cta: '', picture: 'study-room' as const },
]

describe('whatsNew', () => {
  it('reads what she has seen from her account, ignoring anything odd', () => {
    expect([...seenIds({ user_metadata: { whats_new_seen: ['a', 3, null] } })]).toEqual(['a'])
    expect(seenIds({ user_metadata: {} }).size).toBe(0)
    expect(seenIds(null).size).toBe(0)
  })
  it('lists the news she hasn’t seen, newest first', () => {
    expect(unseenNews(new Set(['a']), news).map((n) => n.id)).toEqual(['b'])
    expect(unseenNews(new Set(['a', 'b']), news)).toEqual([])
  })
  it('puts NEW on the nav item until she opens it, for 30 days at most', () => {
    const dec3 = new Date(2026, 11, 3)
    expect(hasNewTag('/study', new Set(), dec3, news)).toBe(true)
    expect(hasNewTag('/study', new Set(['b']), dec3, news)).toBe(false) // she opened it
    expect(hasNewTag('/home', new Set(), dec3, news)).toBe(false)
    expect(hasNewTag('/plan', new Set(), dec3, news)).toBe(false) // a month old
  })
  it('makes the notification from the entry: short title, its line, its page', () => {
    expect(newsPushMessage({ ...news[0], title: 'Study Room: read your own reviewers', line: 'Read here.' })).toEqual({ id: 'b', title: 'New: Study Room', body: 'Read here.', url: '/study' })
  })
})
