import { describe, expect, it } from 'vitest'
import { BLANK, cleanQuote, growToSentences, hiddenFromFront, clozeBack, clozeFront, dueNow, frontPieces, pageRects, parseRects, splitWords } from './cards'

describe('cleanQuote', () => {
  it('makes one line with single spaces and joins a word broken at a line end', () => {
    expect(cleanQuote('  The indirect anti-\n  globulin test\n(IAT)  detects ')).toBe('The indirect antiglobulin test (IAT) detects')
  })
  it('keeps a real hyphen', () => {
    expect(cleanQuote('IgG-sensitized cells')).toBe('IgG-sensitized cells')
  })
})

describe('cloze cards', () => {
  const words = splitWords('The indirect antiglobulin test (IAT) detects antibodies in the serum.')

  it('hides each run of tapped words as one blank, keeping punctuation', () => {
    const hidden = new Set([1, 6, 7, 8, 9])
    expect(clozeFront(words, hidden)).toBe(`The ${BLANK} antiglobulin test (IAT) detects ${BLANK}.`)
    expect(clozeBack(words, hidden)).toBe('indirect · antibodies in the serum')
  })
  it('keeps brackets around a hidden word', () => {
    expect(clozeFront(words, new Set([4]))).toBe(`The indirect antiglobulin test (${BLANK}) detects antibodies in the serum.`)
    expect(clozeBack(words, new Set([4]))).toBe('IAT')
  })
  it('finds the hidden words again from a saved front (to edit the card)', () => {
    for (const hidden of [new Set([1, 6, 7, 8, 9]), new Set([4]), new Set([0]), new Set([9])]) {
      expect(hiddenFromFront(words, clozeFront(words, hidden))).toEqual(hidden)
    }
  })
  it('gives no hidden words for a front that isn’t from this sentence', () => {
    expect(hiddenFromFront(words, 'What does the IAT detect?')).toEqual(new Set())
  })
  it('splits the front into text and blanks for drawing', () => {
    expect(frontPieces(`The ${BLANK} test`)).toEqual([
      { text: 'The ', blank: false },
      { text: BLANK, blank: true },
      { text: ' test', blank: false },
    ])
  })
})

describe('pageRects', () => {
  const page = { left: 100, top: 50, width: 800, height: 1000 }
  it('turns screen boxes into shares of the page and joins boxes on one line', () => {
    expect(
      pageRects(
        [
          { left: 180, top: 250, width: 200, height: 20 },
          { left: 380, top: 250, width: 100, height: 20 }, // same line, touching
          { left: 180, top: 275, width: 300, height: 20 }, // next line
          { left: 0, top: 0, width: 0.5, height: 20 }, // too thin
        ],
        page,
      ),
    ).toEqual([
      [0.1, 0.2, 0.375, 0.02],
      [0.1, 0.225, 0.375, 0.02],
    ])
  })
  it('drops boxes outside the page', () => {
    expect(pageRects([{ left: 0, top: 0, width: 50, height: 20 }], page)).toEqual([])
  })
})

describe('parseRects', () => {
  it('keeps only well-formed boxes', () => {
    expect(parseRects([[0.1, 0.2, 0.3, 0.02], [1, 2], 'x', [0, 0, 2, 0]])).toEqual([[0.1, 0.2, 0.3, 0.02]])
    expect(parseRects(null)).toEqual([])
  })
})

describe('dueNow', () => {
  it('keeps cards due now or before', () => {
    const now = new Date('2026-12-01T10:00:00Z')
    const cards = [{ due: '2026-12-01T09:00:00Z' }, { due: '2026-12-01T10:00:00Z' }, { due: '2026-12-02T10:00:00Z' }]
    expect(dueNow(cards, now)).toHaveLength(2)
  })
})

describe('growToSentences', () => {
  const text = '6. A Detection of ABO and Rh requires different conditions. ABO antibodies react best at room temperature. Rh antibodies are generally immune IgG molecules. Detection may require 37°C incubation.'
  const grown = (part: string) => {
    const start = text.indexOf(part)
    const r = growToSentences(text, start, start + part.length)
    return text.slice(r.start, r.end)
  }
  it('grows half a sentence to the whole sentence', () => {
    expect(grown('are generally immune')).toBe('Rh antibodies are generally immune IgG molecules.')
  })
  it('grows a selection across two sentences to both whole sentences', () => {
    expect(grown('room temperature. Rh antibodies are generally')).toBe('ABO antibodies react best at room temperature. Rh antibodies are generally immune IgG molecules.')
  })
  it('doesn’t stop at a list marker ("6.", "A"), and leaves it out of the card', () => {
    expect(grown('Detection of ABO')).toBe('Detection of ABO and Rh requires different conditions.')
  })
  it('keeps a list marker she selected herself', () => {
    expect(grown('6. A Detection of ABO')).toBe('6. A Detection of ABO and Rh requires different conditions.')
  })
  it('keeps "A" when it starts a sentence (not a marker)', () => {
    const t = 'It was fine. A patient tests positive for weak D.'
    const i = t.indexOf('tests positive')
    const r = growToSentences(t, i, i + 'tests positive'.length)
    expect(t.slice(r.start, r.end)).toBe('A patient tests positive for weak D.')
  })
  it('keeps a selection that is already whole sentences', () => {
    expect(grown('Rh antibodies are generally immune IgG molecules.')).toBe('Rh antibodies are generally immune IgG molecules.')
  })
  it('only finishes the words when there is no sentence end before or after (a heading at the top of a page)', () => {
    const t = 'Turgeon Hematology Study Questions 1 | Page CHAPTER 1 SAFETY AND QUALITY IN THE LABORATORY'
    const i = t.indexOf('APTER 1 SAFETY')
    const r = growToSentences(t, i, i + 'APTER 1 SAFE'.length)
    expect(t.slice(r.start, r.end)).toBe('CHAPTER 1 SAFETY')
  })
})
