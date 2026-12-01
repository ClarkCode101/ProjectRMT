// Reading in the Study Room counts as studying (streak, This week, weekly recap): a day with at least
// READ_DAY_SECONDS of reading, all sittings of that day added up. Pure, so it can be tested.
import { localDateKey } from '@/lib/activity'

/** 5 minutes: enough to be real study, too much for a quick peek to keep a streak alive. */
export const READ_DAY_SECONDS = 5 * 60

/** Reading per day ("YYYY-MM-DD" → seconds), only the days that reach READ_DAY_SECONDS. The day a sitting ended counts. */
export function readingDays(sessions: readonly { ended_at: string | null; seconds: number }[]): Map<string, number> {
  const perDay = new Map<string, number>()
  for (const s of sessions) {
    if (!s.ended_at || !(s.seconds > 0)) continue
    const key = localDateKey(new Date(s.ended_at))
    perDay.set(key, (perDay.get(key) ?? 0) + s.seconds)
  }
  return new Map([...perDay].filter(([, seconds]) => seconds >= READ_DAY_SECONDS))
}

/** "Read 32 min", "Read 1 h 5 min" (a reading-only day on This week). */
export function readLabel(seconds: number): string {
  const min = Math.round(seconds / 60)
  if (min < 60) return `Read ${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `Read ${h} h` : `Read ${h} h ${m} min`
}
