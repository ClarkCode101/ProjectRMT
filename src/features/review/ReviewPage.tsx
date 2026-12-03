import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/dashboard'
import { useTopicPerformance } from '@/features/dashboard/api'
import { reviewStatesOptions } from '@/features/flashcards/api'
import { FieldOfView } from '@/features/flashcards/FieldOfView'
import { GamePicker, type GameSlide } from '@/features/games/GamePicker'
import { useMistakes } from '@/features/mistakes/api'
import { TubeFigure } from '@/features/quiz/TubeFigure'
import { tubeStatus } from '@/features/quiz/tube'
import { useStudyCards } from '@/features/study/api'
import { SUBJECT_COLOR } from '@/lib/books'
import { BOARD_RUN_KEY, nextPaperIndex, parseBoardRun, type BoardRun } from '@/lib/boardRun'
import { formatPercent, overallStats, summarizePerformance } from '@/lib/quiz'
import { useSubjects, useTopics } from '@/lib/referenceData'
import { dueNow } from '@/lib/studyRoom/cards'
import { readLastMode, REVIEW_PATH, saveLastMode, type ReviewMode } from './review'

// /review → the three ways to test yourself in one place (PROJECT_PLAN.md §10): the same swipe row as Games,
// each mode an object with what's waiting today under it. Practice, Mock exam and Flashcards keep their own pages.

function readRun(): BoardRun | null {
  try {
    const raw = localStorage.getItem(BOARD_RUN_KEY)
    return raw ? parseBoardRun(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** A small exam booklet (the Mock exam's cover, in miniature): the subject's band, which paper, its code. */
function Booklet({ code, label }: { code: string; label: string }) {
  const color = SUBJECT_COLOR[code] ?? '#0B6382'
  return (
    <span className="flex h-64 w-48 flex-col overflow-hidden rounded-2xl border-[3px] border-ink bg-card shadow-toon md:h-80 md:w-60">
      <span className="h-4 shrink-0 border-b-[3px] border-ink" style={{ background: color }} />
      <span className="flex flex-1 flex-col gap-3 p-4">
        <span className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{label}</span>
        <span className="font-heading text-5xl leading-none font-bold md:text-6xl" style={{ color }}>
          {code}
        </span>
        <span className="block h-2 rounded-full bg-border" />
        <span className="block h-2 w-3/4 rounded-full bg-border" />
        <span className="block h-2 w-5/6 rounded-full bg-border" />
        <span className="mt-auto block h-3 rounded-full border-2 border-ink" style={{ background: `linear-gradient(90deg, ${color} 40%, transparent 40%)` }} />
      </span>
    </span>
  )
}

export default function ReviewPage() {
  const navigate = useNavigate()
  const subjects = useSubjects()
  const topics = useTopics()
  const performance = useTopicPerformance()
  const mistakes = useMistakes()
  const reviewStates = useQuery(reviewStatesOptions)
  const studyCards = useStudyCards()
  const [now] = useState(() => new Date())
  const [run] = useState(readRun)

  // ---------- Practice: her overall score, the weakest subject, and her mistakes to answer again ----------
  const summary = summarizePerformance(performance.data ?? [], subjects.data ?? [], topics.data ?? [])
  const overall = overallStats(summary)
  const mistakeCount = mistakes.data?.length ?? 0
  const practiceParts = [
    overall.answered > 0 && overall.accuracy !== null ? `Overall ${formatPercent(overall.accuracy)}` : 'Six subjects, ten items at a time',
    overall.weakest && `weakest: ${overall.weakest.code}`,
    mistakeCount > 0 && `${mistakeCount} to review again`,
  ].filter(Boolean) as string[]

  // ---------- Mock exam: the next paper of her Full Board run ----------
  const next = run ? nextPaperIndex(run) : null
  const paper = run && next !== null ? run.papers[next] : null
  const total = run?.papers.length ?? summary.length
  const firstCode = paper?.code ?? summary[0]?.code ?? 'CC'
  const mockLine = !run ? `Full Board · ${total} papers, like the real exam` : paper ? `Full Board · paper ${next! + 1} of ${total} next: ${paper.code}` : 'Full Board done · see your result'

  // ---------- Flashcards: cards due now (question cards + the ones she made from her PDFs) ----------
  const pdfDue = dueNow(studyCards.map((c) => c.review), now).length
  const due = dueNow(reviewStates.data ?? [], now).length + pdfDue
  const cardsLine = due === 0 ? 'All caught up · new cards waiting' : `${due} ${due === 1 ? 'card' : 'cards'} due${pdfDue > 0 ? ` · ${pdfDue} from your PDFs` : ''}`

  const modes: GameSlide[] = [
    {
      id: 'practice',
      title: 'Practice',
      status: (
        <>
          <span className="font-bold text-foreground">{practiceParts[0]}</span>
          {practiceParts.slice(1).map((p) => ` · ${p}`)}
        </>
      ),
      statusLabel: practiceParts.join(', '),
      alert: null,
      art: (
        <span className="flex items-end gap-1.5 md:gap-2.5">
          {summary.map((s) => (
            <TubeFigure key={s.subjectId} code={s.code} accuracy={s.accuracy} status={tubeStatus(s.accuracy, s.belowPassing)} animateFill={false} />
          ))}
        </span>
      ),
    },
    {
      id: 'mock',
      title: 'Mock exam',
      status: <span className="font-bold text-foreground">{mockLine}</span>,
      statusLabel: mockLine,
      alert: null,
      art: <Booklet code={firstCode} label={run && !paper ? 'Run done' : `Paper ${(next ?? 0) + 1} of ${total}`} />,
    },
    {
      id: 'flashcards',
      title: 'Flashcards',
      status: <span className="font-bold text-foreground">{cardsLine}</span>,
      statusLabel: cardsLine,
      alert: null,
      art: (
        <span className="block w-56 md:w-72">
          <FieldOfView code="All" label={due > 0 ? `${due} due` : undefined} />
        </span>
      ),
    },
  ]

  return (
    // Tablets and computers: one screen tall, like Games. Phones: it scrolls if it must.
    <div className="mx-auto flex max-w-5xl flex-col gap-4 md:h-[calc(100dvh-2.5rem)] md:min-h-150">
      <PageHeader title="Review" subtitle="Test yourself: pick how." />
      <GamePicker
        games={modes}
        initial={readLastMode()}
        onShow={(id) => saveLastMode(id as ReviewMode)}
        onOpen={(id) => {
          saveLastMode(id as ReviewMode)
          navigate(REVIEW_PATH[id as ReviewMode])
        }}
        label="Ways to review"
        noun="mode"
        tapLabel="Tap to start"
      />
    </div>
  )
}
