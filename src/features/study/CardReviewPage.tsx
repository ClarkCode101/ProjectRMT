import { useQuery } from '@tanstack/react-query'
import { BookOpen, Microscope } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ExitButton } from '@/components/ExitButton'
import { FullPageMessage } from '@/components/FullPageMessage'
import { useFocusMode } from '@/components/layoutContext'
import { HeroPanel, heroButtonClass } from '@/components/report'
import { quietHeroButtonClass } from '@/features/plan/planStyles'
import { formatInterval, GRADES, LEARN_AHEAD_MS, previewIntervals, Rating, review, rowToCard, State, type Grade } from '@/lib/fsrs'
import { dueNow } from '@/lib/studyRoom/cards'
import { cn } from '@/lib/utils'
import { saveStudyCardReview, studyCardsOptions, useStudyFiles, type StudyCard, type StudyFile } from './api'
import { CardFront } from './CardFront'
import { DeleteConfirm } from './CardsSheet'
import { editDraft } from './cardDraft'
import { MakeCardDialog, type CardDraft } from './MakeCardDialog'
import { useDeleteCard } from './useDeleteCard'

// The same rating buttons as Flashcards: white, except Again (light red: it comes right back) and Good (light blue).
const GRADE_LOOK = {
  [Rating.Again]: { label: 'Again', key: '1', className: 'bg-wrong-soft text-wrong hover:brightness-[0.98]' },
  [Rating.Hard]: { label: 'Hard', key: '2', className: 'bg-card text-foreground hover:bg-secondary/40' },
  [Rating.Good]: { label: 'Good', key: '3', className: 'bg-[#D5F1F6] text-primary-deep hover:brightness-[0.98]' },
  [Rating.Easy]: { label: 'Easy', key: '4', className: 'bg-card text-foreground hover:bg-secondary/40' },
} as Record<Grade, { label: string; key: string; className: string }>

/** Most cards in one sitting: a short, finishable review. The rest wait for the next one. */
const MAX_CARDS = 30

/** The time now: read in click / key handlers and the first setup, never while drawing. */
const clock = () => new Date()

/**
 * /study/cards (?file=ID for one PDF): her cards that are due, one at a time, on the same "slide under the
 * microscope" as Flashcards: the answer is out of focus until Focus, then Again / Hard / Good / Easy (FSRS).
 */
export default function CardReviewPage() {
  useFocusMode(true)
  const [params] = useSearchParams()
  const fileId = params.get('file')
  const cards = useQuery(studyCardsOptions)
  const files = useStudyFiles()

  if (cards.isPending || files.isPending) return <FullPageMessage>Getting your cards…</FullPageMessage>
  if (cards.isError) return <FullPageMessage>Couldn’t load your cards. Check your internet connection, then refresh.</FullPageMessage>

  const fileOf = (id: string) => files.data?.find((f) => f.id === id) ?? null
  const mine = (cards.data ?? []).filter((c) => fileId === null || c.fileId === fileId)
  return <Review cards={mine} fileOf={fileOf} backTo={fileId ? '/study' : '/flashcards'} />
}

/** The cards for a sitting: due now, oldest due first, at most MAX_CARDS. */
function pickDeck(cards: readonly StudyCard[], now: Date): StudyCard[] {
  return dueNow(
    cards.map((c) => ({ ...c, due: c.review.due })),
    now,
  )
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, MAX_CARDS)
}

function Review({ cards, fileOf, backTo }: { cards: StudyCard[]; fileOf: (id: string) => StudyFile | null; backTo: string }) {
  const navigate = useNavigate()
  const [shownAt, setShownAt] = useState(clock)
  const [deck] = useState(() => pickDeck(cards, shownAt))
  const [queue, setQueue] = useState(deck)
  const [revealed, setRevealed] = useState(false)
  const [done, setDone] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<CardDraft | null>(null)
  const card = queue[0]
  // Delete the card on screen (a wrong or unneeded card): out of this sitting too.
  const del = useDeleteCard(() => {
    setQueue((q) => q.slice(1))
    setRevealed(false)
  })

  const fsrsCard = card ? rowToCard(card.review, shownAt) : null
  const intervals = fsrsCard ? previewIntervals(fsrsCard, shownAt) : null

  function rate(grade: Grade) {
    if (!card || !fsrsCard || !revealed) return
    const at = clock()
    const next = review(fsrsCard, grade, at)
    setError(null)
    saveStudyCardReview(card.id, next).catch(() => setError('Couldn’t save your last rating. Check your internet connection.'))
    const updated: StudyCard = {
      ...card,
      review: { ...card.review, due: next.due.toISOString(), stability: next.stability, difficulty: next.difficulty, elapsed_days: next.elapsed_days, scheduled_days: next.scheduled_days, reps: next.reps, lapses: next.lapses, state: next.state, last_review: at.toISOString() },
    }
    // Coming back within ~20 minutes (Again on a new card): later in this sitting.
    const again = next.due.getTime() - at.getTime() <= LEARN_AHEAD_MS
    setQueue((q) => (again ? [...q.slice(1), updated] : q.slice(1)))
    setDone((d) => d + 1)
    setRevealed(false)
    setShownAt(clock())
  }

  // Keyboard, as in Flashcards: Space / Enter brings it into focus, 1–4 rates. Not while a dialog is open.
  const keys = useRef({ rate, revealed, reveal: () => setRevealed(true) })
  useEffect(() => {
    keys.current = { rate, revealed, reveal: () => setRevealed(true) }
  })
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return
      const k = keys.current
      if (!k.revealed && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault()
        k.reveal()
        return
      }
      const grade = GRADES[Number(event.key) - 1]
      if (k.revealed && grade !== undefined) k.rate(grade)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (!card || !fsrsCard || !intervals) {
    return (
      <div className="mx-auto max-w-xl space-y-4 sm:pt-6">
        <HeroPanel labelledBy="cards-done" className="space-y-4">
          <h1 id="cards-done" className="font-heading text-3xl font-bold">
            {deck.length === 0 ? 'No cards due' : 'All caught up'}
          </h1>
          <p className="text-white/85">
            {deck.length === 0
              ? 'Your cards come back right before you’d forget them. Make more by selecting a sentence while reading.'
              : 'Each card comes back right before you’d forget it.'}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
            <Link to="/study" className={heroButtonClass}>
              <BookOpen className="size-5" aria-hidden />
              Back to Study Room
            </Link>
            {backTo !== '/study' && (
              <Link to={backTo} className={quietHeroButtonClass}>
                Back to Flashcards
              </Link>
            )}
          </div>
        </HeroPanel>
      </div>
    )
  }

  const file = fileOf(card.fileId)
  const progress = done / (done + queue.length)

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Exit, and how many are left (cards rated "Again" come back, so the count can go up again). */}
      <div className="flex items-center gap-3 text-sm">
        <ExitButton onClick={() => navigate(backTo)} />
        <div className="h-3 flex-1 overflow-hidden rounded-full border-2 border-ink bg-secondary" role="progressbar" aria-label="Cards done" aria-valuemin={0} aria-valuemax={done + queue.length} aria-valuenow={done}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
        <p className="shrink-0 font-semibold tabular-nums">
          {queue.length} <span className="font-normal text-muted-foreground">left</span>
        </p>
      </div>

      {/* The slide: its label end says where the card came from (her PDF and page). The answer is out of focus
          until Focus. key: each card mounts out of focus, so the next answer never shows sharp for a moment. */}
      <article key={`${card.id}-${done}`} className="animate-in fade-in overflow-hidden rounded-3xl border-[2.5px] border-ink bg-card shadow-toon duration-200">
        <p className="flex items-center gap-2 border-b-[2.5px] border-ink bg-secondary/70 px-5 py-2.5 text-sm text-muted-foreground sm:px-7">
          <span aria-hidden className="h-3.5 w-5 shrink-0 rounded-[4px] border-2 border-ink bg-card" />
          <span className="font-heading font-bold text-primary">{file && file.subject !== 'MIXED' ? file.subject : 'My card'}</span>
          <span className="truncate">
            · {file?.name ?? 'Your PDF'} · p. {card.page}
          </span>
          {fsrsCard.state === State.New && <span className="ml-auto shrink-0 rounded-md border-2 border-ink bg-highlight px-1.5 font-heading text-xs font-bold text-foreground">NEW</span>}
        </p>

        <div className="space-y-5 px-5 py-6 sm:px-7 sm:py-8">
          <CardFront front={card.front} className="text-center text-xl font-bold text-balance sm:text-2xl" />

          <div className="relative">
            <div aria-hidden={!revealed} className={cn('space-y-3 transition-[filter,opacity] duration-500 ease-out', !revealed && 'pointer-events-none opacity-60 blur-[10px] select-none')}>
              <div className="rounded-2xl border-[2.5px] border-ink bg-correct-soft px-4 py-3">
                <p className="text-xs font-bold tracking-wide text-correct uppercase">Answer</p>
                <p className="font-heading text-xl font-bold text-correct sm:text-2xl">{card.back}</p>
              </div>
              {card.quote && <p className="leading-relaxed text-foreground/90">“{card.quote}”</p>}
            </div>
            {!revealed && (
              <p className="absolute inset-0 flex items-center justify-center">
                <span className="rounded-full border-2 border-ink bg-card px-3 py-1 text-xs font-semibold text-muted-foreground shadow-toon-sm">Out of focus. Think of the answer first.</span>
              </p>
            )}
          </div>

          {/* After focusing: back to the page it came from, or fix / remove the card. */}
          {revealed && (
            <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1 border-t border-border pt-3 text-sm">
              <button type="button" onClick={() => setEditing(editDraft(card, file?.name ?? 'Your PDF'))} className="font-bold text-muted-foreground hover:text-foreground hover:underline">
                Edit
              </button>
              <button type="button" onClick={del.ask} className="font-bold text-muted-foreground hover:text-wrong hover:underline">
                Delete
              </button>
              <Link to={`/study/read/${card.fileId}?page=${card.page}`} className="font-bold text-primary hover:underline">
                Open page
              </Link>
            </div>
          )}
          {del.asking && <DeleteConfirm busy={del.busy} onYes={() => void del.remove(card.id)} onNo={del.cancel} />}
          {del.error && <p role="alert" className="text-sm font-semibold text-wrong">{del.error}</p>}
        </div>
      </article>

      {error && <p role="alert" className="text-center text-sm font-semibold text-wrong">{error}</p>}

      {!revealed ? (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl border-[2.5px] border-ink bg-primary font-heading text-lg font-semibold text-primary-foreground shadow-toon outline-none transition-[transform,box-shadow] duration-75 hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-1 active:shadow-none"
        >
          <Microscope className="size-5" aria-hidden />
          Focus
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-center text-sm font-semibold text-muted-foreground">How well did you know it?</p>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Rate this card">
            {GRADES.map((g) => {
              const look = GRADE_LOOK[g]
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => rate(g)}
                  aria-keyshortcuts={look.key}
                  aria-label={`${look.label}, comes back in ${formatInterval(intervals[g])}`}
                  className={cn(
                    'flex h-16 flex-col items-center justify-center rounded-2xl border-[2.5px] border-ink font-heading shadow-toon-sm outline-none transition-[transform,box-shadow,background-color] duration-75 active:translate-y-[3px] active:shadow-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    look.className,
                  )}
                >
                  <span className="text-base font-semibold">{look.label}</span>
                  <span className="text-xs font-semibold opacity-80 tabular-nums">{formatInterval(intervals[g])}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      <p className="hidden text-center text-xs text-muted-foreground md:block">Space to focus · 1–4 to rate</p>

      <MakeCardDialog
        draft={editing}
        onClose={() => setEditing(null)}
        onSaved={(changed) => {
          // The card on screen shows its new words right away.
          setQueue((q) => (q.length > 0 ? [{ ...q[0], ...changed }, ...q.slice(1)] : q))
          setEditing(null)
        }}
      />
    </div>
  )
}
