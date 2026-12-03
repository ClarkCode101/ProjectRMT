// "What's new": a sheet on Home, once per new feature, the first time a member opens the app after the update.
// Written here by the owner, newest first. What she has seen and tried is kept on her account (user metadata,
// like the welcome popup), so it doesn't come back on another device. Nothing to run in Supabase.
import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type WhatsNewPoint = { icon: 'book' | 'cards' | 'streak' | 'swipe' | 'waiting' | 'resume'; title: string; text: string }

export type WhatsNew = {
  /** never change it once released: it's how "seen" is remembered */
  id: string
  /** "YYYY-MM-DD", the day it came out */
  date: string
  title: string
  line: string
  /** three short things it does for her */
  points: WhatsNewPoint[]
  /** where "Try" goes, and the nav item that carries the NEW tag */
  to: string
  cta: string
  /** the small picture of the feature at the top of the sheet */
  picture: 'study-room' | 'review'
}

/** Newest first. Adding one: a new entry at the top (and a picture in WhatsNewSheet.tsx if it needs a new one). */
export const WHATS_NEW: readonly WhatsNew[] = [
  {
    id: 'review',
    date: '2026-12-03',
    title: 'Review: test yourself in one place',
    line: 'Practice, Mock exam and Flashcards now live together, so your menu is shorter.',
    points: [
      { icon: 'swipe', title: 'One place to test yourself', text: 'Swipe to Practice, Mock exam or Flashcards.' },
      { icon: 'waiting', title: 'See what’s waiting', text: 'Your score, the next paper and cards due, before you start.' },
      { icon: 'resume', title: 'Starts where you left off', text: 'It opens on the one you used last.' },
    ],
    to: '/review',
    cta: 'Open Review',
    picture: 'review',
  },
  {
    id: 'study-room',
    date: '2026-12-01',
    title: 'Study Room: read your own reviewers',
    line: 'Add your PDF reviewers and notes, and study them right here.',
    points: [
      { icon: 'book', title: 'See what you’ve covered', text: 'Chapters found for you, and how much of each you’ve read.' },
      { icon: 'cards', title: 'Turn a sentence into a card', text: 'Select it while reading; it comes back in review.' },
      { icon: 'streak', title: 'Reading keeps your streak', text: '5 minutes in the Study Room counts as a study day.' },
    ],
    to: '/study',
    cta: 'Try the Study Room',
    picture: 'study-room',
  },
]

/** The NEW tag on a nav item goes away after this many days, even if she never opens it. */
const NEW_TAG_DAYS = 30

/** A list of ids saved on her account; anything else counts as none. */
function idsIn(value: unknown): Set<string> {
  return new Set(Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
}

export function seenIds(user: Pick<User, 'user_metadata'> | null | undefined): Set<string> {
  return idsIn(user?.user_metadata?.whats_new_seen)
}

export function triedIds(user: Pick<User, 'user_metadata'> | null | undefined): Set<string> {
  return idsIn(user?.user_metadata?.whats_new_tried)
}

/** The news she hasn't seen yet, newest first. */
export function unseenNews(seen: ReadonlySet<string>, list: readonly WhatsNew[] = WHATS_NEW): WhatsNew[] {
  return list.filter((n) => !seen.has(n.id))
}

/** True when the nav item for `path` should carry NEW: a feature there she hasn't opened, less than 30 days old. */
export function hasNewTag(path: string, tried: ReadonlySet<string>, today: Date, list: readonly WhatsNew[] = WHATS_NEW): boolean {
  return list.some((n) => n.to === path && !tried.has(n.id) && today.getTime() - new Date(`${n.date}T00:00:00`).getTime() < NEW_TAG_DAYS * 86_400_000)
}

async function addIds(key: 'whats_new_seen' | 'whats_new_tried', current: ReadonlySet<string>, ids: readonly string[]) {
  const next = [...new Set([...current, ...ids])]
  const { error } = await supabase.auth.updateUser({ data: { [key]: next } })
  if (error) throw error
}

/** Remembers that she saw these (closed the sheet, or tapped Try). */
export function markSeen(user: Pick<User, 'user_metadata'> | null | undefined, ids: readonly string[]) {
  return addIds('whats_new_seen', seenIds(user), ids)
}

/** Remembers that she opened the feature (the NEW tag goes away). */
export function markTried(user: Pick<User, 'user_metadata'> | null | undefined, id: string) {
  return addIds('whats_new_tried', triedIds(user), [id])
}

/** The notification the admin can send for one entry (migration 0050): "New: Study Room", its line, opens its page. */
export function newsPushMessage(n: WhatsNew): { id: string; title: string; body: string; url: string } {
  return { id: n.id, title: `New: ${n.title.split(':')[0]}`, body: n.line, url: n.to }
}

/** Every news id: a new member has them all marked seen with the welcome popup (it's all new to her anyway). */
export const ALL_NEWS_IDS = WHATS_NEW.map((n) => n.id)

/** DEV ONLY (Home's DEV button): forget what she saw and opened, so the sheet and the NEW tag come back. */
export async function resetNewsForDev() {
  const { error } = await supabase.auth.updateUser({ data: { whats_new_seen: [], whats_new_tried: [] } })
  if (error) throw error
}
