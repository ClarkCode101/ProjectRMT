import { BookOpen } from 'lucide-react'
import { HeroPanel, heroButtonClass } from '@/components/report'
import { quietHeroButtonClass } from '@/features/plan/planStyles'
import { chapterMap, durationLabel, finePercentLabel, hasChapters, nextAfter, pageRangeLabel, readInPart, shareRead } from '@/lib/studyRoom/progress'
import type { StudyFile } from './api'
import { ChapterMap } from './ChapterMap'
import { subjectColor } from './subjectColor'

export type SessionSummary = {
  /** every page read in this sitting (re-reads too) */
  pages: ReadonlySet<number>
  /** pages read for the first time */
  newPages: ReadonlySet<number>
  seconds: number
  firstPage: number
  lastPage: number
}

/**
 * The end of a sitting, on the same dark panel as the other results screens: what she read, for how long,
 * how far the PDF moved, and the chapter map with this sitting's pages in gold. Then: keep reading, or back.
 */
export function SessionReport({ file, summary, onBack, onKeepReading }: { file: StudyFile; summary: SessionSummary; onBack: () => void; onKeepReading: () => void }) {
  const chapters = hasChapters(file.parts)
  const after = new Set([...file.pagesRead, ...summary.newPages])
  const before = shareRead(file.pagesRead, file.pageCount)
  const now = shareRead(after, file.pageCount)
  const finished = file.parts.filter((p) => {
    const pages = p.end - p.start + 1
    return readInPart(p, after) === pages && readInPart(p, file.pagesRead) < pages
  })
  const segments = chapterMap(file.parts, after, summary.lastPage, summary.newPages)
  // What's next: the rest of the chapter she stopped in, else the next unfinished one after it (not the first in the book).
  const next = nextAfter(file.parts, after, summary.lastPage)
  const nextPart = next === null ? null : file.parts[next.index]
  const word = chapters ? 'chapter' : 'part'

  const headline =
    finished.length === 1
      ? `${finished[0].title} is done.`
      : finished.length > 1
        ? `${finished.length} ${word}s done.`
        : summary.pages.size > 0
          ? 'Good session.'
          : 'Time well spent.'

  return (
    <div className="mx-auto max-w-2xl space-y-4 sm:pt-6">
      <HeroPanel labelledBy="session-heading" className="space-y-5">
        <div>
          <p className="font-heading text-sm font-bold tracking-widest text-[#8fe0b0] uppercase">Session complete</p>
          <h1 id="session-heading" className="mt-1 font-heading text-3xl font-bold break-words">
            {headline}
          </h1>
          <p className="mt-1 text-white/75">
            {file.name} · {pageRangeLabel(Math.min(summary.firstPage, summary.lastPage), Math.max(summary.firstPage, summary.lastPage))} · {durationLabel(summary.seconds)}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat value={String(summary.pages.size)} label={summary.pages.size === 1 ? 'page read' : 'pages read'} />
          <Stat value={summary.seconds < 60 ? '<1' : String(Math.round(summary.seconds / 60))} label={summary.seconds >= 60 && summary.seconds < 90 ? 'minute' : 'minutes'} />
          {/* One decimal under 10%: a session in an 850-page book moves it by tenths ("0.2%"), and that should show. */}
          <Stat value={finePercentLabel(now)} label={now > before ? `of the PDF, up from ${finePercentLabel(before)}` : 'of the PDF read'} gold={now > before} />
          <Stat value={String(finished.length)} label={`${word}s finished`} />
        </dl>

        <div className="space-y-2 rounded-2xl border-2 border-white/15 bg-white/5 p-4">
          <p className="text-xs font-bold tracking-wide text-white/60 uppercase">This session in the PDF</p>
          <ChapterMap segments={segments} color={subjectColor(file.subject)} tone="dark" showCurrent={false} />
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/70">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-sm bg-highlight" aria-hidden /> read for the first time now
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-sm" style={{ background: subjectColor(file.subject) }} aria-hidden /> read before
            </span>
          </p>
        </div>

        <p className="rounded-xl border-2 border-white/15 bg-white/10 px-3.5 py-2.5 text-white/90">
          {nextPart
            ? next?.same
              ? `Next: the rest of ${nextPart.title}, ${next.pagesLeft} ${next.pagesLeft === 1 ? 'page' : 'pages'} left.`
              : `Next: ${nextPart.title}, ${next?.pagesLeft} ${next?.pagesLeft === 1 ? 'page' : 'pages'} left.`
            : `You’ve read every page of this PDF.`}
        </p>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <button type="button" onClick={onBack} className={quietHeroButtonClass}>
            Back to Study Room
          </button>
          {nextPart && (
            <button type="button" onClick={onKeepReading} className={heroButtonClass}>
              <BookOpen className="size-5" aria-hidden />
              Keep reading
            </button>
          )}
        </div>
      </HeroPanel>
    </div>
  )
}

function Stat({ value, label, gold = false }: { value: string; label: string; gold?: boolean }) {
  return (
    <div className="rounded-2xl border-2 border-white/15 bg-white/10 px-3.5 py-3">
      <dd className={gold ? 'font-heading text-3xl leading-none font-bold text-highlight tabular-nums' : 'font-heading text-3xl leading-none font-bold tabular-nums'}>{value}</dd>
      <dt className="mt-1.5 text-sm leading-snug text-white/70">{label}</dt>
    </div>
  )
}
