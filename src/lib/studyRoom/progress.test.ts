import { describe, expect, it } from 'vitest'
import {
  partPosition,
  chapterMap,
  finePercentLabel,
  nextAfter,
  chaptersFromHeadings,
  headingNumber,
  joinWithNext,
  onePart,
  renamePart,
  splitAt,
  tidyTitle,
  durationLabel,
  hasChapters,
  mergePages,
  nextUnfinishedPart,
  parseParts,
  partIndexOf,
  partsFor,
  percentLabel,
  readInPart,
  resumePage,
  shareRead,
  splitEvery,
} from './progress'

describe('splitEvery', () => {
  it('makes 10-page parts', () => {
    expect(splitEvery(34)).toEqual([
      { title: 'p. 1–10', start: 1, end: 10 },
      { title: 'p. 11–20', start: 11, end: 20 },
      { title: 'p. 21–30', start: 21, end: 30 },
      { title: 'p. 31–34', start: 31, end: 34 },
    ])
  })
  it('keeps a short file as one part', () => {
    expect(splitEvery(6)).toEqual([{ title: 'p. 1–6', start: 1, end: 6 }])
    expect(splitEvery(1)).toEqual([{ title: 'p. 1', start: 1, end: 1 }])
  })
  it('joins a tiny last piece to the part before it', () => {
    expect(splitEvery(22)).toEqual([
      { title: 'p. 1–10', start: 1, end: 10 },
      { title: 'p. 11–22', start: 11, end: 22 },
    ])
  })
  it('returns nothing for an empty file', () => {
    expect(splitEvery(0)).toEqual([])
  })
})

describe('partsFor', () => {
  it('uses the bookmarks as chapters, with the pages before them as Front pages', () => {
    expect(
      partsFor(50, [
        { title: 'Ch 1  Immunology ', page: 5 },
        { title: 'Ch 2 Genetics', page: 20 },
        { title: 'Ch 3 ABO', page: 35 },
      ]),
    ).toEqual([
      { title: 'Front pages', start: 1, end: 4 },
      { title: 'Ch 1 Immunology', start: 5, end: 19 },
      { title: 'Ch 2 Genetics', start: 20, end: 34 },
      { title: 'Ch 3 ABO', start: 35, end: 50 },
    ])
  })
  it('skips bookmarks that are out of range, out of order, untitled or on the same page', () => {
    expect(
      partsFor(30, [
        { title: 'One', page: 1 },
        { title: 'Same page', page: 1 },
        { title: '', page: 8 },
        { title: 'Two', page: 12 },
        { title: 'Back', page: 6 },
        { title: 'Too far', page: 99 },
      ]),
    ).toEqual([
      { title: 'One', start: 1, end: 11 },
      { title: 'Two', start: 12, end: 30 },
    ])
  })
  it('splits every 10 pages when there are fewer than two chapters', () => {
    expect(partsFor(25, [{ title: 'Only one', page: 1 }])).toEqual(splitEvery(25))
    expect(partsFor(25, [])).toEqual(splitEvery(25))
  })
})

describe('chaptersFromHeadings', () => {
  it('finds "CHAPTER / number / title" at the top of a page (Harr 5th edition)', () => {
    expect(
      chaptersFromHeadings([
        { page: 13, lines: ['CHAPTER 12 Sample Certification (Self-Assessment) Examination', '809'] }, // contents: one line
        { page: 18, lines: ['CHAPTER', '1', 'Hematology', '1.1 Basic Hematology Concepts'] },
        { page: 40, lines: ['22 Chapter 1 | Hematology', 'Answers to Questions 18–23'] }, // running header
        { page: 78, lines: ['  CHAPTER ', '2', 'Hemostasis and Thrombosis'] },
      ]),
    ).toEqual([
      { title: 'Ch 1 · Hematology', page: 18 },
      { title: 'Ch 2 · Hemostasis and Thrombosis', page: 78 },
    ])
  })
  it('takes the title from above when a section comes after the number (Harr 4th edition)', () => {
    expect(
      chaptersFromHeadings([
        { page: 138, lines: ['121', 'Immunohematology', 'CHAPTER', '4', '4.1 Genetics and Immunology of Blood Groups'] },
        { page: 188, lines: ['CHAPTER', '5', '5.1 Instrumentation'] },
      ]),
    ).toEqual([
      { title: 'Ch 4 · Immunohematology', page: 138 },
      { title: 'Chapter 5', page: 188 },
    ])
  })
  it('finds CHAPTER under a list of sections, skips page numbers, and joins a title on two lines (Harr 4th edition)', () => {
    expect(
      chaptersFromHeadings([
        { page: 18, lines: ['1.1 Basic Hematology Concepts', '1.2 Normocytic Anemias', '1.3 Hypochromic', '1.4 Macrocytic', '1.5 WBC Disorders', '1.6 Acute Leukemias', '1.7 Lymphoproliferative', '1.8 Problem Solving', 'CHAPTER', '1', 'Hematology', '1'] },
        { page: 58, lines: ['2.1 Coagulation', 'CHAPTER', '2', '41', 'Hemostasis'] },
        { page: 344, lines: ['CHAPTER', '6', '6.1 Routine Urine Tests', '6.2 Urine Microscopy', '327', 'Urinalysis and', 'Body Fluids'] },
        { page: 398, lines: ['CHAPTER', '7', '7.5 Cocci', '7.6 Aerobic Gram-Positive Rods, Spirochetes,', 'Mycoplasmas and Ureaplasmas, and Chlamydia', '7.7 Anaerobic Bacteria', '381', 'Microbiology'] },
        { page: 576, lines: ['CHAPTER', '11', '551', 'Sample Certification', '(Self-Assessment)', 'Examination', '1. In absorption spectrophotometry:'] },
      ]),
    ).toEqual([
      { title: 'Ch 1 · Hematology', page: 18 },
      { title: 'Ch 2 · Hemostasis', page: 58 },
      { title: 'Ch 6 · Urinalysis and Body Fluids', page: 344 },
      { title: 'Ch 7 · Microbiology', page: 398 },
      { title: 'Ch 11 · Sample Certification (Self-Assessment)', page: 576 },
    ])
  })
  it('keeps the longest run of numbers going up: a contents page and running headers drop out', () => {
    expect(
      chaptersFromHeadings([
        { page: 13, lines: ['CHAPTER', '12', 'Sample Certification'] }, // the end of the contents
        { page: 18, lines: ['CHAPTER', '1', 'Hematology'] },
        { page: 19, lines: ['Chapter 1 Hematology'] }, // running header: same number, later page
        { page: 78, lines: ['CHAPTER', '2', 'Hemostasis'] },
        { page: 809, lines: ['CHAPTER', '12', 'Sample Certification'] },
      ]),
    ).toEqual([
      { title: 'Ch 1 · Hematology', page: 18 },
      { title: 'Ch 2 · Hemostasis', page: 78 },
      { title: 'Ch 12 · Sample Certification', page: 809 },
    ])
  })
  it('reads one-line headings, word and Roman numbers, and Unit / Lesson / Module / Part', () => {
    expect(
      chaptersFromHeadings([
        { page: 1, lines: ['UNIT ONE: Blood Banking Basics', 'ABO is the most important...'] },
        { page: 9, lines: ['Unit 2 - Rh System'] },
        { page: 15, lines: ['unit III', 'Antibody Screening'] },
      ]),
    ).toEqual([
      { title: 'Unit 1 · Blood Banking Basics', page: 1 },
      { title: 'Unit 2 · Rh System', page: 9 },
      { title: 'Unit 3 · Antibody Screening', page: 15 },
    ])
    expect(chaptersFromHeadings([{ page: 3, lines: ['Lesson 1'] }, { page: 7, lines: ['Lesson 2'] }])).toEqual([
      { title: 'Lesson 1', page: 3 },
      { title: 'Lesson 2', page: 7 },
    ])
  })
  it('ignores a contents line (it ends with a page number) and headings low on the page', () => {
    expect(
      chaptersFromHeadings([
        { page: 2, lines: ['Contents', 'Chapter 1 Hematology 1', 'Chapter 2 Hemostasis 41'] },
        { page: 5, lines: ['Some notes', 'more notes', 'and more', 'Chapter 1 is about blood'] },
      ]),
    ).toEqual([])
  })
  it('uses the word that appears most when a PDF has two kinds (Part and Chapter)', () => {
    const found = chaptersFromHeadings([
      { page: 1, lines: ['PART I', 'Hematology'] },
      { page: 2, lines: ['Chapter 1', 'Red cells'] },
      { page: 10, lines: ['Chapter 2', 'White cells'] },
      { page: 20, lines: ['Chapter 3', 'Platelets'] },
    ])
    expect(found.map((f) => f.title)).toEqual(['Ch 1 · Red cells', 'Ch 2 · White cells', 'Ch 3 · Platelets'])
  })
  it('finds CHAPTER in capitals anywhere on a page; low on the page means it starts on the next (Turgeon notes)', () => {
    const filler = (n: number) => Array.from({ length: n }, (_, i) => `answer line ${i}`)
    expect(
      chaptersFromHeadings([
        { page: 1, lines: ['Turgeon', 'Study questions', 'CHAPTER 1 SAFETY AND QUALITY IN THE', 'HEMATOLOGY LABORATORY', ...filler(20)] },
        { page: 22, lines: ['x', 'y', 'CHAPTER 9 APLASTIC AND RELATED ANEMIAS', ...filler(40), 'CHAPTER 10 IRON DEFICIENCY ANEMIA AND', 'ANEMIA OF CHRONIC DISEASE', 'z'] },
        { page: 52, lines: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'CHAPTER 25 BODY FLUID ANALYSIS', ...filler(7)] },
        { page: 53, lines: ['The patient was referred to chapter 26 for more', ...filler(10)] }, // lower case: prose
      ]),
    ).toEqual([
      { title: 'Ch 1 · Safety and Quality in the Hematology Laboratory', page: 1 },
      { title: 'Ch 9 · Aplastic and Related Anemias', page: 22 },
      { title: 'Ch 10 · Iron Deficiency Anemia and Anemia of Chronic Disease', page: 23 },
      { title: 'Ch 25 · Body Fluid Analysis', page: 52 },
    ])
  })
  it('turns titles in capitals into Title Case, and leaves mixed case alone', () => {
    expect(tidyTitle('LEUKOCYTES: THE GRANULOCYTIC AND MONOCYTIC SERIES')).toBe('Leukocytes: the Granulocytic and Monocytic Series')
    expect(tidyTitle('Immunohematology')).toBe('Immunohematology')
    expect(tidyTitle('ABO AND RH SYSTEMS')).toBe('ABO and Rh Systems')
    expect(tidyTitle('ANEMIAS: RED BLOOD CELL (RBC) MORPHOLOGY')).toBe('Anemias: Red Blood Cell (RBC) Morphology')
  })
  it('skips a contents page full of CHAPTER lines', () => {
    expect(
      chaptersFromHeadings([
        { page: 11, lines: ['Contents', 'CHAPTER 1 Hematology', 'CHAPTER 2 Hemostasis', 'CHAPTER 3 Immunology'] },
        { page: 18, lines: ['CHAPTER', '1', 'Hematology'] },
        { page: 78, lines: ['CHAPTER', '2', 'Hemostasis'] },
      ]).map((c) => c.page),
    ).toEqual([18, 78])
  })
  it('needs at least two chapters', () => {
    expect(chaptersFromHeadings([{ page: 4, lines: ['CHAPTER', '1', 'Only one'] }])).toEqual([])
  })
  it('finds nothing in plain notes', () => {
    expect(chaptersFromHeadings([{ page: 1, lines: ['Coagulation factors', 'Factor I = fibrinogen'] }])).toEqual([])
  })
})

describe('parseParts', () => {
  const good = [
    { title: 'A', start: 1, end: 4 },
    { title: 'B', start: 5, end: 9 },
  ]
  it('accepts parts that cover every page in order', () => {
    expect(parseParts(good, 9)).toEqual(good)
  })
  it('falls back to 10-page parts for anything else', () => {
    expect(parseParts(good, 12)).toEqual(splitEvery(12)) // doesn't reach the end
    expect(parseParts([{ title: 'A', start: 2, end: 9 }], 9)).toEqual(splitEvery(9)) // doesn't start at 1
    expect(parseParts('nope', 9)).toEqual(splitEvery(9))
    expect(parseParts([null], 9)).toEqual(splitEvery(9))
  })
})

describe('hasChapters', () => {
  it('is false for the every-10-pages split and true for real chapters', () => {
    expect(hasChapters(splitEvery(34))).toBe(false)
    expect(hasChapters(onePart(34))).toBe(false)
    expect(hasChapters(partsFor(50, [{ title: 'A', page: 1 }, { title: 'B', page: 20 }]))).toBe(true)
    expect(hasChapters(splitAt(splitEvery(34), 14, 'Coag factors'))).toBe(true)
  })
})

describe('fixing the parts', () => {
  const parts = splitEvery(34) // p. 1–10, 11–20, 21–30, 31–34

  it('renames a part, and an empty name goes back to the page range', () => {
    expect(renamePart(parts, 1, '  Coag   factors ')[1].title).toBe('Coag factors')
    expect(renamePart(renamePart(parts, 1, 'X'), 1, '   ')[1].title).toBe('p. 11–20')
  })
  it('splits a part at a page; unnamed neighbours get their new page range', () => {
    expect(splitAt(parts, 14, 'Coag factors').slice(0, 3)).toEqual([
      { title: 'p. 1–10', start: 1, end: 10 },
      { title: 'p. 11–13', start: 11, end: 13 },
      { title: 'Coag factors', start: 14, end: 20 },
    ])
    expect(splitAt(parts, 14)[2].title).toBe('p. 14–20')
  })
  it('does nothing when the page already starts a part or is outside the file', () => {
    expect(splitAt(parts, 11)).toEqual(parts)
    expect(splitAt(parts, 99)).toEqual(parts)
  })
  it('joins a part with the next, keeping the first name', () => {
    const named = renamePart(parts, 0, 'Basics')
    expect(joinWithNext(named, 0).slice(0, 2)).toEqual([
      { title: 'Basics', start: 1, end: 20 },
      { title: 'p. 21–30', start: 21, end: 30 },
    ])
    expect(joinWithNext(parts, 1)[1]).toEqual({ title: 'p. 11–30', start: 11, end: 30 })
    expect(joinWithNext(parts, 3)).toEqual(parts) // the last part has nothing after it
  })
  it('turns the whole file into one part', () => {
    expect(onePart(34)).toEqual([{ title: 'p. 1–34', start: 1, end: 34 }])
  })
  it('reads numbers as digits, words or Roman numerals', () => {
    expect([headingNumber('3'), headingNumber('THREE'), headingNumber('iii'), headingNumber('0'), headingNumber('lots')]).toEqual([3, 3, 3, null, null])
  })
})

describe('reading progress', () => {
  const parts = splitEvery(34)
  const read = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])

  it('finds the part of a page', () => {
    expect(partIndexOf(parts, 1)).toBe(0)
    expect(partIndexOf(parts, 21)).toBe(2)
    expect(partIndexOf(parts, 99)).toBe(3)
  })
  it('counts pages read in a part and in the whole file', () => {
    expect(readInPart(parts[0], read)).toBe(10)
    expect(readInPart(parts[1], read)).toBe(2)
    expect(shareRead(read, 34)).toBeCloseTo(12 / 34)
    expect(shareRead(new Set([1, 99]), 34)).toBeCloseTo(1 / 34) // pages outside the file don't count
  })
  it('rounds the percent down, so it says 100% only when every page is read', () => {
    expect(percentLabel(0.996)).toBe('99%')
    expect(percentLabel(1)).toBe('100%')
  })
  it('merges pages without repeats, in order', () => {
    expect(mergePages([3, 1], [2, 3, 10])).toEqual([1, 2, 3, 10])
  })
  it('finds the first part not fully read', () => {
    expect(nextUnfinishedPart(parts, read)).toBe(1)
    expect(nextUnfinishedPart(splitEvery(3), new Set([1, 2, 3]))).toBeNull()
  })
  it('keeps the resume page inside the file', () => {
    expect(resumePage(40, 34)).toBe(34)
    expect(resumePage(0, 34)).toBe(1)
    expect(resumePage(12, 34)).toBe(12)
  })
})

describe('nextAfter', () => {
  const parts = splitEvery(34) // p. 1–10, 11–20, 21–30, 31–34
  it('is the rest of the part she is in, when it isn’t finished', () => {
    expect(nextAfter(parts, new Set([11, 12]), 12)).toEqual({ index: 1, pagesLeft: 8, same: true })
  })
  it('is the next unfinished part after it, not the first one in the book', () => {
    const read = new Set([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) // part 1 unread, part 2 done
    expect(nextAfter(parts, read, 20)).toEqual({ index: 2, pagesLeft: 10, same: false })
  })
  it('goes back to the start when everything after is read, and is null when all is read', () => {
    const read = new Set(Array.from({ length: 24 }, (_, i) => i + 11)) // 11–34 read
    expect(nextAfter(parts, read, 34)).toEqual({ index: 0, pagesLeft: 10, same: false })
    expect(nextAfter(parts, new Set(Array.from({ length: 34 }, (_, i) => i + 1)), 5)).toBeNull()
  })
})

describe('finePercentLabel', () => {
  it('shows one decimal under 10%, so small steps in a big book show', () => {
    expect(finePercentLabel(2 / 850)).toBe('0.2%')
    expect(finePercentLabel(0)).toBe('0%')
    expect(finePercentLabel(0.41)).toBe('41%')
  })
})

describe('chapterMap', () => {
  it('gives each part its page width, what was read before, and what was read this session', () => {
    const parts = splitEvery(20)
    const read = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    const session = new Set([11, 12, 13, 14])
    const map = chapterMap(parts, read, 14, session)
    expect(map.map((s) => [s.pages, s.read, s.session, s.current])).toEqual([
      [10, 1, 0, false],
      [10, 0, 0.4, true],
    ])
  })
})

describe('durationLabel', () => {
  it('reads like people talk', () => {
    expect(durationLabel(20)).toBe('less than a minute')
    expect(durationLabel(25 * 60)).toBe('25 min')
    expect(durationLabel(65 * 60)).toBe('1 h 5 min')
    expect(durationLabel(120 * 60)).toBe('2 h')
  })
})

describe('partPosition', () => {
  const part = (title: string) => ({ title, start: 1, end: 1 })
  it('says Chapter when the names are plain titles', () => {
    expect(partPosition([part('Hemostasis'), part('Immunology')], 0, true)).toBe('Chapter 1 of 2')
  })
  it('says Part when the names carry their own numbers, so they never disagree', () => {
    expect(partPosition([part('Ch 2 · Safety'), part('Ch 3 · Specimens')], 0, true)).toBe('Part 1 of 2')
    expect(partPosition([part('Chapter 5 Iron')], 0, true)).toBe('Part 1 of 1')
  })
  it('says Part for page-range parts', () => {
    expect(partPosition([part('Pages 1–10'), part('Pages 11–20')], 1, false)).toBe('Part 2 of 2')
  })
})
