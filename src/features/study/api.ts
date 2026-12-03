// Study Room data: her PDFs' progress on her account (study_files, study_sessions; migration 0048).
// The PDFs themselves are on the device (lib/studyRoom/deviceFiles.ts).
import { queryOptions, useQuery } from '@tanstack/react-query'
import { isSubject, parseParts, type Part, type Subject } from '@/lib/studyRoom/progress'
import { readingDays } from '@/lib/studyRoom/readingDays'
import { parseRects, type Rect } from '@/lib/studyRoom/cards'
import { cardToRow, type Card, type ReviewRow } from '@/lib/fsrs'
import { supabase } from '@/lib/supabase'

export type StudyFile = {
  id: string
  fingerprint: string
  name: string
  subject: Subject
  pageCount: number
  parts: Part[]
  pagesRead: ReadonlySet<number>
  lastPage: number
  readingSeconds: number
  lastReadAt: string | null
  createdAt: string
}

const COLUMNS = 'id, fingerprint, name, subject, page_count, parts, pages_read, last_page, reading_seconds, last_read_at, created_at'

type Row = {
  id: string
  fingerprint: string
  name: string
  subject: string
  page_count: number
  parts: unknown
  pages_read: number[] | null
  last_page: number
  reading_seconds: number
  last_read_at: string | null
  created_at: string
}

function toStudyFile(row: Row): StudyFile {
  return {
    id: row.id,
    fingerprint: row.fingerprint,
    name: row.name,
    subject: isSubject(row.subject) ? row.subject : 'MIXED',
    pageCount: row.page_count,
    parts: parseParts(row.parts, row.page_count),
    pagesRead: new Set(row.pages_read ?? []),
    lastPage: row.last_page,
    readingSeconds: row.reading_seconds,
    lastReadAt: row.last_read_at,
    createdAt: row.created_at,
  }
}

/** Her PDFs, the one read most recently first (then the newest added). */
export const studyFilesOptions = queryOptions({
  queryKey: ['study-files'],
  queryFn: async (): Promise<StudyFile[]> => {
    await flushPendingProgress() // progress that couldn't be sent last time goes first, so the shelf is up to date
    const { data, error } = await supabase.from('study_files').select(COLUMNS)
    if (error) throw error
    return (data as Row[]).map(toStudyFile).sort((a, b) => sortKey(b).localeCompare(sortKey(a)))
  },
})

function sortKey(file: StudyFile) {
  return file.lastReadAt ?? file.createdAt
}

export function useStudyFiles() {
  return useQuery(studyFilesOptions)
}

/**
 * Adds a PDF to her account. The same PDF added before (same fingerprint) keeps its progress:
 * only its name and subject are updated, and the existing row comes back.
 */
export async function addStudyFile(input: { fingerprint: string; name: string; subject: Subject; pageCount: number; parts: Part[] }): Promise<{ file: StudyFile; existed: boolean }> {
  const existing = await supabase.from('study_files').select(COLUMNS).eq('fingerprint', input.fingerprint).maybeSingle()
  if (existing.error) throw existing.error
  if (existing.data) {
    const { data, error } = await supabase.from('study_files').update({ name: input.name, subject: input.subject }).eq('id', existing.data.id).select(COLUMNS).single()
    if (error) throw error
    return { file: toStudyFile(data as Row), existed: true }
  }
  const { data, error } = await supabase
    .from('study_files')
    .insert({ fingerprint: input.fingerprint, name: input.name, subject: input.subject, page_count: input.pageCount, parts: input.parts })
    .select(COLUMNS)
    .single()
  if (error) throw error
  return { file: toStudyFile(data as Row), existed: false }
}

/** Saves her chapters / parts after she renames, splits or joins them. What she has read stays (it is kept per page). */
export async function updateStudyFileParts(id: string, parts: Part[]) {
  const { error } = await supabase.from('study_files').update({ parts }).eq('id', id)
  if (error) throw error
}

/** Removes a PDF and its progress from her account (its sessions go with it). */
export async function deleteStudyFile(id: string) {
  const { error } = await supabase.from('study_files').delete().eq('id', id)
  if (error) throw error
}

// ---------- Progress while reading ----------

type PendingProgress = { pages: number[]; lastPage: number; seconds: number }
type PendingSession = { fileId: string; startedAt: string; endedAt: string; seconds: number; firstPage: number; lastPage: number; pagesRead: number }

const PENDING_KEY = 'projectrmt:study-pending'

type Pending = { progress: Record<string, PendingProgress>; sessions: PendingSession[] }

function readPending(): Pending {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as Pending | null
    if (raw && typeof raw === 'object' && raw.progress && Array.isArray(raw.sessions)) return raw
  } catch {
    // a bad value is just dropped
  }
  return { progress: {}, sessions: [] }
}

function writePending(pending: Pending) {
  try {
    if (Object.keys(pending.progress).length === 0 && pending.sessions.length === 0) localStorage.removeItem(PENDING_KEY)
    else localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    // storage full or blocked: the progress of this sitting may be lost, the reading still works
  }
}

async function sendProgress(fileId: string, p: PendingProgress) {
  const { error } = await supabase.rpc('mark_pages_read', { p_file: fileId, p_pages: p.pages, p_last_page: p.lastPage, p_seconds: p.seconds })
  if (error) throw error
}

/**
 * Saves pages read, her place, and reading time. When it can't be sent (offline), it waits on the device
 * and goes with the next save or the next time the Study Room opens. Never throws.
 */
export async function saveProgress(fileId: string, progress: PendingProgress): Promise<boolean> {
  const pending = readPending()
  const waiting = pending.progress[fileId]
  const merged: PendingProgress = waiting
    ? { pages: [...new Set([...waiting.pages, ...progress.pages])], lastPage: progress.lastPage, seconds: waiting.seconds + progress.seconds }
    : progress
  try {
    await sendProgress(fileId, merged)
    delete pending.progress[fileId]
    writePending(pending)
    return true
  } catch {
    pending.progress[fileId] = merged
    writePending(pending)
    return false
  }
}

/** Saves one sitting (for the session report history and, later, the streak). Waits on the device when offline. */
export async function saveSession(session: PendingSession): Promise<void> {
  const ok = await insertSession(session)
  if (!ok) {
    const pending = readPending()
    pending.sessions.push(session)
    writePending(pending)
  }
}

async function insertSession(s: PendingSession): Promise<boolean> {
  const { error } = await supabase.from('study_sessions').insert({
    file_id: s.fileId,
    started_at: s.startedAt,
    ended_at: s.endedAt,
    seconds: s.seconds,
    first_page: s.firstPage,
    last_page: s.lastPage,
    pages_read: s.pagesRead,
  })
  // A file removed in the meantime (foreign key): drop the session instead of retrying forever.
  return !error || error.code === '23503'
}

/** Sends what is waiting on the device. Never throws. */
export async function flushPendingProgress(): Promise<void> {
  const pending = readPending()
  for (const [fileId, progress] of Object.entries(pending.progress)) {
    try {
      await sendProgress(fileId, progress)
      delete pending.progress[fileId]
    } catch {
      // still offline: keep it
    }
  }
  const left: PendingSession[] = []
  for (const s of pending.sessions) if (!(await insertSession(s))) left.push(s)
  pending.sessions = left
  writePending(pending)
}

// ---------- Reading days (streak, This week, weekly recap) ----------

/**
 * Her reading per day in the Study Room ("YYYY-MM-DD" → seconds), days of 5 minutes or more, for the last 400 days.
 * If it can't load (offline), no reading days: the streak then counts answers only, as before.
 */
export const readingDaysOptions = queryOptions({
  queryKey: ['study-reading-days'],
  queryFn: async (): Promise<Map<string, number>> => {
    const since = new Date(Date.now() - 400 * 86_400_000).toISOString()
    const { data, error } = await supabase.from('study_sessions').select('ended_at, seconds').gte('ended_at', since)
    if (error) return new Map()
    return readingDays(data ?? [])
  },
})

const NO_READING: ReadonlyMap<string, number> = new Map()

export function useReadingDays(): ReadonlyMap<string, number> {
  return useQuery(readingDaysOptions).data ?? NO_READING
}

// ---------- Cards she made from her PDFs (migration 0049) ----------

export type StudyCard = {
  id: string
  fileId: string
  page: number
  /** the sentence she selected; null for a typed card */
  quote: string | null
  front: string
  back: string
  /** the yellow mark on the page (shares of the page); [] for a typed card */
  rects: Rect[]
  /** the FSRS schedule, in the same shape as Flashcards (question_id = the card's id) */
  review: ReviewRow
  createdAt: string
}

const CARD_COLUMNS = 'id, file_id, page, quote, front, back, rects, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review, created_at'

type CardRow = {
  id: string
  file_id: string
  page: number
  quote: string | null
  front: string
  back: string
  rects: unknown
  due: string
  stability: number | null
  difficulty: number | null
  elapsed_days: number | null
  scheduled_days: number | null
  reps: number | null
  lapses: number | null
  state: number | null
  last_review: string | null
  created_at: string
}

function toStudyCard(row: CardRow): StudyCard {
  return {
    id: row.id,
    fileId: row.file_id,
    page: row.page,
    quote: row.quote,
    front: row.front,
    back: row.back,
    rects: parseRects(row.rects),
    review: {
      question_id: row.id,
      due: row.due,
      stability: row.stability,
      difficulty: row.difficulty,
      elapsed_days: row.elapsed_days,
      scheduled_days: row.scheduled_days,
      reps: row.reps,
      lapses: row.lapses,
      state: row.state,
      last_review: row.last_review,
    },
    createdAt: row.created_at,
  }
}

/** The reader's "make a card" tip was shown: never again, on any device (kept on her account, like What's new). */
export async function markCardTipSeen(): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { card_tip_seen: true } })
  if (error) throw error
}

/** All her cards, oldest first (a card's place in its PDF is its page). */
export const studyCardsOptions = queryOptions({
  queryKey: ['study-cards'],
  queryFn: async (): Promise<StudyCard[]> => {
    const { data, error } = await supabase.from('study_cards').select(CARD_COLUMNS).order('created_at')
    if (error) throw error
    return (data as CardRow[]).map(toStudyCard)
  },
})

const NO_CARDS: StudyCard[] = []

export function useStudyCards(): StudyCard[] {
  return useQuery(studyCardsOptions).data ?? NO_CARDS
}

/** Saves a new card. It is due right away as a new card: the first review comes with the next session. */
export async function createStudyCard(card: { fileId: string; page: number; quote: string | null; front: string; back: string; rects: Rect[] }): Promise<void> {
  const { error } = await supabase.from('study_cards').insert({ file_id: card.fileId, page: card.page, quote: card.quote, front: card.front, back: card.back, rects: card.rects })
  if (error) throw error
}

/** Changes what a card says. Its review schedule stays as it is. */
export async function updateStudyCard(id: string, card: { front: string; back: string }): Promise<void> {
  const { error } = await supabase.from('study_cards').update({ front: card.front, back: card.back }).eq('id', id)
  if (error) throw error
}

export async function deleteStudyCard(id: string): Promise<void> {
  const { error } = await supabase.from('study_cards').delete().eq('id', id)
  if (error) throw error
}

/** Saves a card's new schedule after Again / Hard / Good / Easy. */
export async function saveStudyCardReview(id: string, card: Card): Promise<void> {
  const { question_id: _id, ...fields } = cardToRow(id, card)
  const { error } = await supabase.from('study_cards').update(fields).eq('id', id)
  if (error) throw error
}
