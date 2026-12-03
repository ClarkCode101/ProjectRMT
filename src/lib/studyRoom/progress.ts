// Study Room: how a PDF is split into parts, and how much of it she has read. Pure functions (unit-tested).
// Saved on her account (study_files, migration 0048); the PDF itself stays on her device.

/** A chapter, or a page range when the PDF has no chapters. Pages are 1-based, `end` included. */
export type Part = { title: string; start: number; end: number }

/** A bookmark from the PDF's outline: its title and the page it points to. */
export type OutlineEntry = { title: string; page: number }

/** A PDF with no chapters is split every this many pages. */
export const PAGES_PER_PART = 10
/** A page counts as read after it has been on screen this long (quick flipping doesn't count). */
export const READ_AFTER_MS = 5000
/** A leftover piece this short at the end is joined to the part before it, instead of being its own tiny part. */
const MIN_LAST_PART = 3

export type Subject = 'CC' | 'MICRO' | 'HEMA' | 'BBIS' | 'CM' | 'HTMLE' | 'MIXED'
export const SUBJECTS: readonly Subject[] = ['CC', 'MICRO', 'HEMA', 'BBIS', 'CM', 'HTMLE', 'MIXED']

export function isSubject(value: unknown): value is Subject {
  return typeof value === 'string' && (SUBJECTS as readonly string[]).includes(value)
}

/** "p. 1–10", or "p. 7" for a one-page part. */
export function pageRangeLabel(start: number, end: number): string {
  return start === end ? `p. ${start}` : `p. ${start}–${end}`
}

/** Splits a PDF with no chapters into parts of PAGES_PER_PART pages ("p. 1–10", "p. 11–20" ...). */
export function splitEvery(pageCount: number, size = PAGES_PER_PART): Part[] {
  if (pageCount < 1) return []
  const parts: Part[] = []
  for (let start = 1; start <= pageCount; start += size) {
    const end = Math.min(start + size - 1, pageCount)
    parts.push({ title: pageRangeLabel(start, end), start, end })
  }
  const last = parts[parts.length - 1]
  if (parts.length > 1 && last.end - last.start + 1 < MIN_LAST_PART) {
    parts.pop()
    const prev = parts[parts.length - 1]
    parts[parts.length - 1] = { title: pageRangeLabel(prev.start, last.end), start: prev.start, end: last.end }
  }
  return parts
}

/**
 * The parts of a PDF: its chapters when its bookmarks (top level) give at least two, else every 10 pages.
 * Bookmarks out of range, out of order, or on the same page as the one before are skipped.
 * Pages before the first chapter (cover, contents) become "Front pages".
 */
export function partsFor(pageCount: number, outline: readonly OutlineEntry[]): Part[] {
  const starts: OutlineEntry[] = []
  for (const entry of outline) {
    const title = entry.title.replace(/\s+/g, ' ').trim()
    if (!title || !Number.isInteger(entry.page) || entry.page < 1 || entry.page > pageCount) continue
    const prev = starts[starts.length - 1]
    if (prev && entry.page <= prev.page) continue
    starts.push({ title: title.slice(0, 120), page: entry.page })
  }
  if (starts.length < 2) return splitEvery(pageCount)

  const parts: Part[] = []
  if (starts[0].page > 1) parts.push({ title: 'Front pages', start: 1, end: starts[0].page - 1 })
  starts.forEach((entry, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].page - 1 : pageCount
    parts.push({ title: entry.title, start: entry.page, end })
  })
  return parts
}

/** The first lines of one page's text (to look for chapter headings in PDFs without bookmarks). */
export type PageLines = { page: number; lines: string[] }

/** How many lines from the top of a page are looked at for a heading on its own ("CHAPTER" / "1"); some books list the sections above it. */
const HEADING_LINES = 16
/** A heading on one line ("Chapter 3: Hematology", "UNIT ONE") only counts in the first few lines, where a page starts. */
const ONE_LINE_HEADING_LINES = 3
/** How many lines of a page are read in all (headings in capitals count anywhere on the page). */
export const PAGE_LINES = 200

/** The words that start a chapter in reviewers and notes. The one used most in a PDF wins. */
const HEADING_WORDS = ['chapter', 'unit', 'lesson', 'module', 'part'] as const
type HeadingWord = (typeof HEADING_WORDS)[number]
const HEADING_LABEL: Record<HeadingWord, string> = { chapter: 'Ch', unit: 'Unit', lesson: 'Lesson', module: 'Module', part: 'Part' }

const WORD_NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx']
const NUMBER_PATTERN = `(\\d{1,3}|${WORD_NUMBERS.join('|')}|${ROMAN.join('|')})`

/** "3", "THREE", "III" → 3. null when it isn't a chapter number. */
export function headingNumber(text: string): number | null {
  const t = text.toLowerCase()
  if (/^\d{1,3}$/.test(t)) return Number(t) || null
  const word = WORD_NUMBERS.indexOf(t)
  if (word !== -1) return word + 1
  const roman = ROMAN.indexOf(t)
  return roman === -1 ? null : roman + 1
}

/** A line that can be (part of) a chapter title: has letters, isn't a section ("5.1 Instrumentation") or too long. */
function isTitleLine(line: string | undefined): line is string {
  return !!line && /[a-z]/i.test(line) && !/^\d+(\.\d+)+\s/.test(line) && !/^\d+\.\s/.test(line) && line.length <= 80
}

/** A title broken over lines ("Urinalysis and" / "Body Fluids", "Sample Certification" / "(Self-Assessment)"): joined. */
function joinTitle(lines: readonly string[], from: number): string {
  let title = lines[from]
  for (let i = from + 1; i < Math.min(lines.length, from + 3); i++) {
    const next = lines[i]
    const continues = /(\b(and|of|the|in|to|for|with|on)|&|,|:)$/i.test(title) || next.startsWith('(')
    if (!continues || !isTitleLine(next)) break
    title = `${title} ${next}`
  }
  return title
}

/** The title after line `from`: past page numbers and sections (a section running onto a second line is skipped whole). */
function titleAfter(lines: readonly string[], from: number): string | null {
  let i = from
  while (i < lines.length && (/^\d+$/.test(lines[i]) || /^\d+(\.\d+)+\s/.test(lines[i]) || (i > from && /^\d+(\.\d+)+\s/.test(lines[i - 1]) && /(,|\band)$/i.test(lines[i - 1])))) i++
  return isTitleLine(lines[i]) ? joinTitle(lines, i) : null
}

type Heading = { word: HeadingWord; number: number; title: string | null; page: number }

/** A heading this far down a page (share of its lines) is the start of a chapter whose text is on the next page. */
const LOW_ON_PAGE = 0.75
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with'])
/** Lab abbreviations kept as they are written when a title in capitals is tidied. */
const ABBREVIATIONS: Record<string, string> = Object.fromEntries(
  ['ABO', 'RBC', 'WBC', 'CBC', 'DNA', 'RNA', 'HLA', 'HIV', 'HBV', 'HCV', 'CSF', 'PCR', 'ELISA', 'QC', 'QA', 'PT', 'APTT', 'PTT', 'INR', 'MCV', 'MCH', 'MCHC', 'RDW', 'ESR', 'AIDS', 'DIC', 'TDM', 'POCT', 'MT', 'Rh', 'pH', 'II', 'III', 'IV'].map((a) => [a.toLowerCase(), a]),
)

/** "SAFETY AND QUALITY IN HEMATOLOGY" → "Safety and Quality in Hematology". Titles in mixed case stay as they are. */
export function tidyTitle(title: string): string {
  if (/[a-z]/.test(title) || !/[A-Z]{2}/.test(title)) return title
  return title
    .toLowerCase()
    .split(' ')
    .map((w, i) => {
      const bare = w.replace(/[^a-z]/g, '')
      if (ABBREVIATIONS[bare]) return w.replace(bare, ABBREVIATIONS[bare])
      if (i > 0 && SMALL_WORDS.has(w)) return w
      return w.charAt(0).toUpperCase() + w.slice(1)
    })
    .join(' ')
}

/** The chapter headings on one page (usually none or one; a page of notes can start several chapters). */
function headingsOnPage(page: number, rawLines: readonly string[]): Heading[] {
  const lines = rawLines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const wordAlone = new RegExp(`^(${HEADING_WORDS.join('|')})$`, 'i')
  const numberAlone = new RegExp(`^${NUMBER_PATTERN}$`, 'i')
  // "CHAPTER" / "1" / "Hematology": the word and the number on lines of their own, near the top.
  for (let i = 0; i < Math.min(lines.length - 1, HEADING_LINES); i++) {
    if (!wordAlone.test(lines[i]) || !numberAlone.test(lines[i + 1])) continue
    const number = headingNumber(lines[i + 1])
    if (number === null) continue
    // The title: after the number; if there is none, the line just above (some books put it there).
    const title = titleAfter(lines, i + 2) ?? (isTitleLine(lines[i - 1]) ? lines[i - 1] : null)
    return [{ word: lines[i].toLowerCase() as HeadingWord, number, title, page }]
  }
  // "Chapter 3: Hematology", "UNIT ONE - Blood Banking", "Lesson 2": the word and number starting a line.
  // Near the top in any case; anywhere on the page when the word is in capitals ("CHAPTER 10 IRON DEFICIENCY"),
  // which is how notes that run chapters together mark them. Prose ("Chapter 3 explains...") is rarely in capitals.
  const oneLine = new RegExp(`^(?:\\d{1,4}\\s+)?(${HEADING_WORDS.join('|')})\\s+${NUMBER_PATTERN}\\b\\s*[:.\\-–—|]?\\s*(.*)$`, 'i')
  const found: Heading[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = oneLine.exec(lines[i])
    if (!m) continue
    const atTop = i < ONE_LINE_HEADING_LINES
    if (!atTop && m[1] !== m[1].toUpperCase()) continue
    const number = headingNumber(m[2])
    if (number === null) continue
    // A line in a table of contents ends with a page number ("Chapter 1 Hematology 1"): not a chapter's first page.
    const rest = m[3].trim()
    if (/\s\d{1,4}$/.test(rest)) continue
    const title = rest ? (isTitleLine(rest) ? joinTitle([rest, ...lines.slice(i + 1, i + 3)], 0) : null) : titleAfter(lines, i + 1)
    // Low on the page: the chapter's text starts on the next page.
    const onPage = !atTop && lines.length > 4 && i / lines.length >= LOW_ON_PAGE ? page + 1 : page
    found.push({ word: m[1].toLowerCase() as HeadingWord, number, title, page: onPage })
  }
  // Three or more on one page: a table of contents, not chapters starting.
  return found.length >= 3 ? [] : found
}

/**
 * The longest run of headings whose numbers go up page after page (1, 2, 3 ...), taking the first page for each
 * number. This drops a table of contents ("CHAPTER 12" on page 13, before Chapter 1) and running headers
 * ("Chapter 4 Immunohematology" on every page of chapter 4) without having to know how each book is laid out.
 */
function longestRun(headings: readonly Heading[]): Heading[] {
  const n = headings.length
  const length = new Array<number>(n).fill(1)
  const prev = new Array<number>(n).fill(-1)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      // Numbers and pages both go up: one chapter per page in the run (a contents page can't supply a whole run).
      if (headings[j].number < headings[i].number && headings[j].page < headings[i].page && length[j] + 1 > length[i]) {
        length[i] = length[j] + 1
        prev[i] = j // j only replaces an earlier page when the run gets longer, so the first page wins a tie
      }
    }
  }
  let end = -1
  for (let i = 0; i < n; i++) if (end === -1 || length[i] > length[end]) end = i
  const run: Heading[] = []
  for (let i = end; i !== -1; i = prev[i]) run.unshift(headings[i])
  return run
}

/**
 * Chapters found in the text itself, for PDFs without bookmarks (most reviewers and notes have none).
 * Looks for "Chapter / Unit / Lesson / Module / Part" + a number (1, ONE, I) at the top of a page, keeps the
 * word used most, then the longest run of numbers that go up. Fewer than two: nothing (the PDF gets 10-page parts).
 */
export function chaptersFromHeadings(pages: readonly PageLines[]): OutlineEntry[] {
  const all = pages.flatMap((p) => headingsOnPage(p.page, p.lines))
  let best: Heading[] = []
  for (const word of HEADING_WORDS) {
    const run = longestRun(all.filter((h) => h.word === word))
    if (run.length > best.length) best = run
  }
  if (best.length < 2) return []
  return best.map((h) => {
    // With a title: "Ch 1 · Hematology" (short, the title matters). Without: "Chapter 5" in full.
    const word = h.word[0].toUpperCase() + h.word.slice(1)
    return { title: h.title ? `${HEADING_LABEL[h.word]} ${h.number} · ${tidyTitle(h.title).slice(0, 80)}` : `${word} ${h.number}`, page: h.page }
  })
}

/** Reads `parts` from the database with a shape check. A bad value means "every 10 pages". */
export function parseParts(value: unknown, pageCount: number): Part[] {
  if (!Array.isArray(value)) return splitEvery(pageCount)
  const parts: Part[] = []
  let next = 1
  for (const item of value) {
    if (typeof item !== 'object' || item === null) return splitEvery(pageCount)
    const { title, start, end } = item as Record<string, unknown>
    if (typeof title !== 'string' || !Number.isInteger(start) || !Number.isInteger(end)) return splitEvery(pageCount)
    if (start !== next || (end as number) < (start as number) || (end as number) > pageCount) return splitEvery(pageCount)
    parts.push({ title, start: start as number, end: end as number })
    next = (end as number) + 1
  }
  return next === pageCount + 1 && parts.length > 0 ? parts : splitEvery(pageCount)
}

/** True for a title that is just its page range ("p. 11–20"), i.e. a part nobody named. */
export function isRangeTitle(title: string): boolean {
  return /^p\. \d+(–\d+)?$/.test(title)
}

/** True when at least one part has a real name (a chapter, or one she named), not just page ranges. */
export function hasChapters(parts: readonly Part[]): boolean {
  return parts.some((p) => !isRangeTitle(p.title))
}

/**
 * "Chapter 3 of 38", or "Part 3 of 38" when the names carry their own numbers ("Ch 2 · Safety…"), so the
 * two numbers never seem to disagree (the first chapter of a book of questions is often its "Chapter 2").
 */
export function partPosition(parts: readonly Part[], index: number, chapters: boolean): string {
  const numbered = parts.some((p) => /^(ch(apter)?|unit|lesson|module|part)\.?\s*\d/i.test(p.title))
  return `${chapters && !numbered ? 'Chapter' : 'Part'} ${index + 1} of ${parts.length}`
}

// ---------- Fixing the parts (Add a PDF, Edit chapters, New part while reading) ----------

/** Parts whose name is just a page range get the range they cover now (after a split or a join). */
function relabel(parts: readonly Part[]): Part[] {
  return parts.map((p) => (isRangeTitle(p.title) ? { ...p, title: pageRangeLabel(p.start, p.end) } : p))
}

/** The whole file as one part. */
export function onePart(pageCount: number): Part[] {
  return [{ title: pageRangeLabel(1, pageCount), start: 1, end: pageCount }]
}

/** A new name for one part. An empty name goes back to its page range. */
export function renamePart(parts: readonly Part[], index: number, title: string): Part[] {
  const clean = title.replace(/\s+/g, ' ').trim().slice(0, 120)
  return parts.map((p, i) => (i === index ? { ...p, title: clean || pageRangeLabel(p.start, p.end) } : p))
}

/**
 * Splits the part that holds `page` in two: the new part starts on `page` (named `title`, or its page range).
 * Nothing changes when `page` is already the first page of a part, or outside the file.
 */
export function splitAt(parts: readonly Part[], page: number, title = ''): Part[] {
  const index = parts.findIndex((p) => page > p.start && page <= p.end)
  if (index === -1) return [...parts]
  const part = parts[index]
  const clean = title.replace(/\s+/g, ' ').trim().slice(0, 120)
  const first = { ...part, end: page - 1 }
  const second = { title: clean || pageRangeLabel(page, part.end), start: page, end: part.end }
  return relabel([...parts.slice(0, index), first, second, ...parts.slice(index + 1)])
}

/** Joins a part with the one after it (the first one's name stays). */
export function joinWithNext(parts: readonly Part[], index: number): Part[] {
  if (index < 0 || index >= parts.length - 1) return [...parts]
  const joined = { ...parts[index], end: parts[index + 1].end }
  return relabel([...parts.slice(0, index), joined, ...parts.slice(index + 2)])
}

/** The index of the part a page is in (the last part for a page past the end). */
export function partIndexOf(parts: readonly Part[], page: number): number {
  const i = parts.findIndex((p) => page >= p.start && page <= p.end)
  return i === -1 ? Math.max(0, parts.length - 1) : i
}

/** Pages a and b together, sorted, no repeats. */
export function mergePages(a: readonly number[], b: readonly number[]): number[] {
  return [...new Set([...a, ...b])].sort((x, y) => x - y)
}

/** How many of a part's pages are in `read` (a Set for speed on big books). */
export function readInPart(part: Part, read: ReadonlySet<number>): number {
  let n = 0
  for (let p = part.start; p <= part.end; p++) if (read.has(p)) n++
  return n
}

/** Share of the whole PDF read, 0–1. */
export function shareRead(read: ReadonlySet<number>, pageCount: number): number {
  if (pageCount < 1) return 0
  let n = 0
  for (const p of read) if (p >= 1 && p <= pageCount) n++
  return n / pageCount
}

/**
 * Like percentLabel, with one decimal under 10% ("0.2%"), so a session in a big book still shows it moved.
 * Rounds down too.
 */
export function finePercentLabel(share: number): string {
  if (share > 0 && share < 0.1) return `${(Math.floor(share * 1000) / 10).toFixed(1)}%`
  return percentLabel(share)
}

/** "41%". Rounds down, so 99.6% read doesn't say 100% while a page is still left. */
export function percentLabel(share: number): string {
  return `${Math.floor(share * 100)}%`
}

/** One piece of the chapter map: its width (pages), how much is read (0–1), and how much was read this session (0–1). */
export type MapSegment = { part: Part; pages: number; read: number; session: number; current: boolean }

/**
 * The chapter map: one segment per part, as wide as its number of pages.
 * `sessionPages` = pages read for the first time in this session (shown in gold on the session report).
 */
export function chapterMap(parts: readonly Part[], read: ReadonlySet<number>, currentPage: number, sessionPages: ReadonlySet<number> = new Set()): MapSegment[] {
  const current = partIndexOf(parts, currentPage)
  return parts.map((part, i) => {
    const pages = part.end - part.start + 1
    const fresh = readInPart(part, sessionPages)
    return { part, pages, read: (readInPart(part, read) - fresh) / pages, session: fresh / pages, current: i === current }
  })
}

/** Where to start next time: the page she stopped on, kept inside the PDF. */
export function resumePage(lastPage: number, pageCount: number): number {
  return Math.min(Math.max(1, Math.trunc(lastPage) || 1), Math.max(1, pageCount))
}

/**
 * What to read next after stopping on `page`: the rest of the part she is in when it isn't finished, else the next
 * unfinished part after it, else the first unfinished one from the start. null when every page is read.
 */
export function nextAfter(parts: readonly Part[], read: ReadonlySet<number>, page: number): { index: number; pagesLeft: number; same: boolean } | null {
  const here = partIndexOf(parts, page)
  for (let step = 0; step < parts.length; step++) {
    const i = (here + step) % parts.length
    const p = parts[i]
    const left = p.end - p.start + 1 - readInPart(p, read)
    if (left > 0) return { index: i, pagesLeft: left, same: step === 0 }
  }
  return null
}

/** The first part (from the start) that isn't fully read, or null when all are read. */
export function nextUnfinishedPart(parts: readonly Part[], read: ReadonlySet<number>): number | null {
  const i = parts.findIndex((p) => readInPart(p, read) < p.end - p.start + 1)
  return i === -1 ? null : i
}

/** "25 min", "1 h 5 min", "less than a minute". */
export function durationLabel(seconds: number): string {
  const min = Math.round(seconds / 60)
  if (min < 1) return 'less than a minute'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
