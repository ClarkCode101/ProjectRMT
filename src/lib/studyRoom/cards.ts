// Study Room cards: a sentence she selected in her PDF, with the key words she tapped hidden ("cloze").
// Pure functions (unit-tested). Saved in study_cards (migration 0049); reviewed with FSRS like Flashcards.

/** The longest selection that can become a card: about three sentences. Longer is too much for one card. */
export const MAX_QUOTE_CHARS = 400
/** What a hidden run of words looks like on the front. The card view draws it as a blank line. */
export const BLANK = '_____'

/** The selected text, tidied: one line, single spaces; a word split by a hyphen at a line end is joined. */
export function cleanQuote(text: string): string {
  return text
    .replace(/(\p{Ll})-\s*\n\s*(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}

/** How far a selection may grow to reach the ends of its sentences (each way). */
const MAX_GROW = 300

/**
 * True when the "." / "!" / "?" at `i` ends a sentence: followed by a space (or the end), and not a list marker
 * ("6.", "A.", "B."), an initial or a short abbreviation ("e.g.", "vs.", "No.").
 */
function endsSentence(text: string, i: number): boolean {
  if (!/[.!?]/.test(text[i])) return false
  if (i + 1 < text.length && !/\s/.test(text[i + 1])) return false
  if (text[i] !== '.') return true
  const word = /([\p{L}\p{N}]+)$/u.exec(text.slice(Math.max(0, i - 12), i))?.[1] ?? ''
  if (/^\d+$/.test(word) || word.length === 1) return false
  return !/^(e\.g|i\.e|vs|no|fig|approx|ca|etc|dr|mr|ms|st)$/i.test(word)
}

const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch)
/** Back to the start of the word `i` is in (a selection that began mid-word). */
function wordStart(text: string, i: number): number {
  while (i > 0 && isWordChar(text[i - 1]) && isWordChar(text[i])) i--
  return i
}
/** Forward to the end of the word just before `i`. */
function wordEnd(text: string, i: number): number {
  while (i < text.length && isWordChar(text[i - 1]) && isWordChar(text[i])) i++
  return i
}

/**
 * Grows a selection [start, end) in `text` to whole sentences: back to just after the previous sentence's end,
 * forward to this sentence's end. A card from half a sentence ("room temperature. ___ are generally") makes no
 * sense later. Stays as it is when the sentence ends are too far (a heading, a table).
 */
export function growToSentences(text: string, start: number, end: number): { start: number; end: number } {
  let s = start
  while (s > 0 && start - s < MAX_GROW && !endsSentence(text, s - 1)) s--
  // No sentence end before it (a heading at the top of a page, the page's own header): only finish the word,
  // instead of pulling in the page header and everything above.
  if (start - s >= MAX_GROW || (s === 0 && !endsSentence(text, 0))) s = wordStart(text, start)
  while (s < start && /\s/.test(text[s])) s++
  // A list marker the selection didn't include ("7. A " in a question book's answers, "B. ") isn't part of the fact.
  const marker = /^(?:\d{1,3}[.)]\s+(?:[A-E]\s+(?=[A-Z(]))?|[A-E][.)]\s+)/.exec(text.slice(s))
  if (marker && s + marker[0].length <= start) s += marker[0].length
  let e = end
  // The selection may already stop right after a sentence end ("... serum."): keep that end.
  const lastChar = text.slice(start, end).trimEnd().length + start - 1
  if (!(lastChar >= start && endsSentence(text, lastChar))) {
    while (e < text.length && e - end < MAX_GROW && !endsSentence(text, e - 1)) e++
    if (e - end >= MAX_GROW || (e === text.length && !/[.!?]\s*$/.test(text))) e = wordEnd(text, end)
  }
  return { start: s, end: e }
}

/** The sentence as words she can tap (punctuation stays with its word). */
export function splitWords(quote: string): string[] {
  return quote.split(' ').filter(Boolean)
}

/** "(IAT)," → ["(", "IAT", "),"]: the word itself, and the punctuation around it that stays visible. */
function wordParts(token: string): [string, string, string] {
  const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(token)
  return m ? [m[1], m[2], m[3]] : ['', token, '']
}

/**
 * The front: the sentence with each run of hidden words as one blank. Punctuation around a hidden run stays,
 * so "(IAT)" hidden reads "(_____)".
 */
export function clozeFront(words: readonly string[], hidden: ReadonlySet<number>): string {
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    if (!hidden.has(i)) {
      out.push(words[i])
      continue
    }
    let j = i
    while (j + 1 < words.length && hidden.has(j + 1)) j++
    const before = wordParts(words[i])[0]
    const after = wordParts(words[j])[2]
    out.push(`${before}${BLANK}${after}`)
    i = j
  }
  return out.join(' ')
}

/** The back: the hidden words, one group per blank, in order ("indirect · antibodies in the serum"). */
export function clozeBack(words: readonly string[], hidden: ReadonlySet<number>): string {
  const groups: string[] = []
  for (let i = 0; i < words.length; i++) {
    if (!hidden.has(i)) continue
    let j = i
    while (j + 1 < words.length && hidden.has(j + 1)) j++
    const run = words.slice(i, j + 1).join(' ')
    const [, , end] = wordParts(words[j])
    const [start] = wordParts(words[i])
    groups.push(run.slice(start.length, run.length - end.length))
    i = j
  }
  return groups.join(' · ')
}

/**
 * Which words of the quote are hidden on a saved front (to edit a cloze card: the same words come up tapped).
 * Each blank stands for a run of words; the run ends where the front's next visible word appears.
 * An empty set when the front doesn't match the quote (e.g. a typed card).
 */
export function hiddenFromFront(words: readonly string[], front: string): Set<number> {
  const tokens = front.split(' ').filter(Boolean)
  const hidden = new Set<number>()
  let w = 0
  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t]
    if (!token.includes(BLANK)) {
      if (words[w] !== token) return new Set()
      w++
      continue
    }
    const next = tokens[t + 1]
    let end = w
    if (next === undefined) end = words.length - 1
    else {
      while (end + 1 < words.length && words[end + 1] !== next) end++
      if (end + 1 >= words.length) return new Set()
    }
    if (end < w) return new Set()
    for (let i = w; i <= end; i++) hidden.add(i)
    w = end + 1
  }
  return w === words.length ? hidden : new Set()
}

/** The front split into text and blanks, for drawing the blanks as lines. */
export function frontPieces(front: string): { text: string; blank: boolean }[] {
  return front
    .split(/(_{3,})/)
    .filter((piece) => piece !== '')
    .map((piece) => ({ text: piece, blank: /^_{3,}$/.test(piece) }))
}

// ---------- Where the sentence sits on the page (the yellow mark) ----------

/** One box as shares of the page: [x, y, width, height], each 0–1. */
export type Rect = [number, number, number, number]

const MAX_RECTS = 40

/**
 * The selection's boxes on screen, as shares of the page box, so the mark fits the page at any size.
 * Boxes outside the page or too thin to see are dropped; neighbours on the same line are joined.
 */
export function pageRects(boxes: readonly { left: number; top: number; width: number; height: number }[], page: { left: number; top: number; width: number; height: number }): Rect[] {
  if (page.width <= 0 || page.height <= 0) return []
  const round = (n: number) => Math.round(n * 10000) / 10000
  const rects: Rect[] = []
  for (const b of boxes) {
    if (b.width < 1 || b.height < 1) continue
    const x = (b.left - page.left) / page.width
    const y = (b.top - page.top) / page.height
    const w = b.width / page.width
    const h = b.height / page.height
    if (x + w <= 0 || y + h <= 0 || x >= 1 || y >= 1) continue
    const clipped: Rect = [Math.max(0, x), Math.max(0, y), Math.min(w, 1 - Math.max(0, x)), Math.min(h, 1 - Math.max(0, y))]
    // Same line (about the same top and height) and touching or overlapping: one box.
    const last = rects.at(-1)
    if (last && Math.abs(last[1] - clipped[1]) < clipped[3] * 0.5 && Math.abs(last[3] - clipped[3]) < clipped[3] * 0.5 && clipped[0] <= last[0] + last[2] + 0.01) {
      const right = Math.max(last[0] + last[2], clipped[0] + clipped[2])
      last[2] = right - last[0]
      last[3] = Math.max(last[3], clipped[3])
      continue
    }
    rects.push(clipped)
  }
  return rects.slice(0, MAX_RECTS).map((r) => r.map(round) as Rect)
}

/** Reads `rects` from the database with a shape check. Anything odd: no mark. */
export function parseRects(value: unknown): Rect[] {
  if (!Array.isArray(value)) return []
  return value.filter((r): r is Rect => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && n >= 0 && n <= 1))
}

// ---------- Review ----------

/** Cards due now or before (`due` is an ISO time). */
export function dueNow<T extends { due: string }>(cards: readonly T[], now: Date): T[] {
  const t = now.getTime()
  return cards.filter((c) => new Date(c.due).getTime() <= t)
}
