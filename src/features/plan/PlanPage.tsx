import { useQueryClient } from '@tanstack/react-query'
import { ListChecks, Play, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Dialog } from '@/components/Dialog'
import { FullPageMessage } from '@/components/FullPageMessage'
import { PageHeader } from '@/components/dashboard'
import { heroButtonClass } from '@/components/report'
import { saveStudyDays, studySettingsOptions, useStudySettings, type StudySettings } from '@/features/settings/api'
import { useReadingDays } from '@/features/study/api'
import { FROM_PLAN_PAGE, planTaskLink } from '@/lib/planLinks'
import type { SubjectSummary } from '@/lib/quiz'
import { setDayMode } from '@/lib/studyDays'
import { isFocusTask, reasonFor, type StudyPlan } from '@/lib/studyPlan'
import { cn } from '@/lib/utils'
import { weekRecap } from '@/lib/weeklyRecap'
import { ExamDay, LearnedCard, RestCard, TaskList, TomorrowList } from './PlanCards'
import { PlanDevPanel } from './PlanDevPanel'
import { learnedToday } from './planRecap'
import { quietButtonClass, tagClass, TONE_CLASS } from './planStyles'
import { minutesFor, reasonNote, taskTileLabel, taskTitle, type PlanRow } from './planText'
import { MistakesTile, RoadTile } from './PlanTiles'
import { weekTiles } from './planWeek'
import { markRecapSeen, readRecapSeen } from './recapSeen'
import { useTodaysPlan } from './useTodaysPlan'
import { WeekCard } from './WeekCard'
import { WeeklyRecap } from './WeeklyRecap'

const goldClass = cn(heroButtonClass, 'h-13 min-w-0 px-4 sm:flex sm:w-full')

/**
 * /plan answers one question: what do I do now? Every situation (full, light, rest, comeback, Mock exam, all done,
 * new week, exam day) has the same shape: one big card, then This week, the road to the exam and past mistakes,
 * and one button at the bottom. Design and reasons: STUDY_PLAN.md.
 *
 * Sizes: phone = one column that scrolls; iPad upright = one column, at least one screen tall; `wide` (iPad sideways,
 * laptops) = tasks on the left, the rest on the right. The button always stays on screen (sticky, thumb zone).
 */
export default function PlanPage() {
  const today = useTodaysPlan()
  const settings = useStudySettings()
  // Days of 5 minutes or more of reading in the Study Room: they count as study days.
  const reading = useReadingDays()
  // The plan's "today" (in DEV, maybe a pretend date: planDev.ts).
  const now = today.now
  // The task whose subject she is changing (its place in the plan).
  const [swapIndex, setSwapIndex] = useState<number | null>(null)
  // The weekly recap: the Monday of the last week she closed it for (this device), and the sheet to see it again.
  const [recapSeen, setRecapSeen] = useState(readRecapSeen)
  const [recapOpen, setRecapOpen] = useState(false)

  if (today.loading) return <FullPageMessage>Making today’s plan…</FullPageMessage>
  if (!today.plan) return <FullPageMessage>Couldn’t make today’s plan. Check your internet connection, then refresh.</FullPageMessage>

  const { plan, rows, progress, current, allDone, rest, exam, started, preview, input, summary } = today
  const left = current ? current.items - current.done : 0
  const todo = rows.filter((r) => !r.complete)
  // How long the tasks not done yet still take (a Mock exam has no estimate).
  const minutesLeft = todo.reduce((sum, r) => sum + (minutesFor(r.task, r.items - r.done) ?? 0), 0)

  // "Your week": last week's recap, in the place of today's tasks the first time she opens the page in a new week.
  const lastWeek = input ? weekRecap(input.attempts, now, input.studyDays, reading, input.examDate) : null
  const showRecap = lastWeek !== null && recapSeen !== lastWeek.weekStart && !exam
  // Its focus line: what today's plan works on (on a rest day, tomorrow's).
  const recapFocus = plan.tasks.find(isFocusTask) ?? preview?.task ?? null
  function closeRecap() {
    if (!lastWeek) return
    markRecapSeen(lastWeek.weekStart)
    setRecapSeen(lastWeek.weekStart)
    window.scrollTo({ top: 0 })
  }

  // This week: what she did each day, today, and her choices for the days ahead.
  const tiles = input
    ? weekTiles({
        today: now,
        studyDays: input.studyDays,
        attempts: input.attempts,
        reading,
        dailyTarget: input.dailyTarget,
        examDate: input.examDate,
        todayLabel: rest ? 'Rest' : current ? taskTileLabel(current.task) : 'Done',
        tomorrow: preview,
      })
    : null

  // Past mistakes in the next plan: what's left of today's, or (nothing left to do today) tomorrow's.
  const mistakesRow = rows.find((r) => r.task.kind === 'mistakes')
  const nextMistakes = exam
    ? null
    : current
      ? ({ when: 'today', count: mistakesRow ? mistakesRow.items - mistakesRow.done : 0 } as const)
      : ({ when: 'tomorrow', count: preview?.mistakes ?? 0 } as const)

  // "Tuesday, Dec 15 · 3 tasks · about 26 min"
  const facts = [now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })]
  if (todo.length > 0 && !showRecap) {
    facts.push(`${todo.length} ${todo.length === 1 ? 'task' : 'tasks'}${todo.length < rows.length ? ' left' : ''}`)
    if (minutesLeft > 0) facts.push(`about ${minutesLeft} min${todo.some((r) => r.task.kind === 'mock') ? ' + Mock exam' : ''}`)
  }
  const pill = showRecap
    ? null
    : rest
      ? { text: 'Rest day', className: 'bg-rest-soft text-rest' }
      : allDone
        ? { text: `${rows.length} of ${rows.length} done`, className: 'bg-correct-soft text-correct' }
        : current && plan.mode === 'light'
          ? { text: 'Light day', className: 'bg-primary/10 text-primary-deep' }
          : current && plan.comeback
            ? { text: 'Welcome back', className: 'bg-highlight-soft' }
            : null

  const startLink = current ? { to: planTaskLink(current.task, left), state: FROM_PLAN_PAGE } : null
  const dock = showRecap ? (
    <div className={cn('grid gap-2', startLink && 'grid-cols-[minmax(0,1fr)_auto]')}>
      {startLink && (
        <Link {...startLink} onClick={closeRecap} className={goldClass}>
          <Play className="size-4 shrink-0 fill-current" aria-hidden />
          <span>
            Start<span className="hidden sm:inline"> this week</span>
          </span>
        </Link>
      )}
      <button type="button" onClick={closeRecap} className={startLink ? cn(quietButtonClass, 'h-13') : goldClass}>
        {startLink ? 'See today’s tasks' : 'Got it'}
      </button>
    </div>
  ) : startLink && current ? (
    <Link {...startLink} className={goldClass}>
      <Play className="size-4 shrink-0 fill-current" aria-hidden />
      {/* A long topic takes two lines on a phone instead of being cut off. */}
      <span className="line-clamp-2 min-w-0 text-base leading-tight sm:text-lg">
        {current.done > 0 ? 'Continue' : 'Start'}: {taskTitle(current.task, left)}
      </span>
    </Link>
  ) : rest && settings.data ? (
    // Rest day: only the way to change her mind. All done or exam day: no button, the day has a clear finish line.
    <StudyAnywayButton settings={settings.data} today={now} />
  ) : null

  return (
    <div
      className={cn(
        'mx-auto flex max-w-6xl flex-col gap-4 md:min-h-[calc(100dvh-2.5rem)]',
        // Two columns: header on top, tasks + button on the left, the rest on the right. 3.25rem = the button.
        'wide:grid wide:min-h-[min(calc(100dvh-2.5rem),58rem)] wide:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] wide:gap-x-6',
        dock ? 'wide:grid-rows-[auto_1fr_3.25rem]' : 'wide:grid-rows-[auto_1fr]',
      )}
    >
      <div className="wide:col-span-2">
        <PageHeader
          title="Today’s plan"
          subtitle={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {facts.join(' · ')}
              {pill && <span className={cn('rounded-full border-2 border-ink px-2.5 py-0.5 text-sm font-bold whitespace-nowrap', pill.className)}>{pill.text}</span>}
            </span>
          }
          // DEV ONLY (npm run dev): pretend dates and situations. Never in the deployed app.
          actions={import.meta.env.DEV && <PlanDevPanel today={today} />}
        />
      </div>

      <div className="flex flex-auto flex-col gap-3 wide:col-start-1 wide:row-start-2">
        {showRecap ? (
          <WeeklyRecap recap={lastWeek} focus={recapFocus} />
        ) : exam ? (
          <ExamDay />
        ) : rest ? (
          <RestCard />
        ) : current ? (
          <TaskList plan={plan} rows={rows} currentIndex={current.index} onSwap={setSwapIndex} />
        ) : (
          input && <LearnedCard rows={learnedToday(plan, progress, summary, input.attempts, now)} preview={preview} />
        )}
        {/* A short day: what comes next, so it's clear nothing is missing. */}
        {!showRecap && preview && (rest || (current && plan.mode === 'light')) && <TomorrowList preview={preview} />}
      </div>

      {/* The app picks what to study; she picks when (This week). Then where she stands. */}
      <div className={cn('flex flex-col gap-4 wide:col-start-2 wide:row-start-2', dock && 'wide:row-span-2')}>
        {tiles && settings.data && (
          <WeekCard
            tiles={tiles}
            settings={settings.data}
            today={now}
            todayDone={allDone}
            started={started}
            onRecap={lastWeek && !showRecap ? () => setRecapOpen(true) : undefined}
          />
        )}
        {input && (
          <div className="grid flex-auto gap-4 md:grid-cols-2 wide:grid-cols-1">
            <RoadTile examDate={input.examDate} now={now} />
            <MistakesTile attempts={input.attempts} next={nextMistakes} />
          </div>
        )}
      </div>

      {/* Sticky: always on screen, above the phone's tab bar. On two columns its grid area covers the whole left side
          (self-end puts it at the bottom), so it has room to stick while the page scrolls.
          before: = a strip of page color behind it, so cards scrolling under it don't show around the button. */}
      {dock && (
        <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 before:absolute before:inset-x-0 before:-top-2 before:-bottom-7 before:-z-10 before:bg-background md:bottom-5 md:before:-bottom-5 wide:col-start-1 wide:row-span-2 wide:row-start-2 wide:self-end">
          {dock}
        </div>
      )}

      {lastWeek && (
        <Dialog open={recapOpen} onClose={() => setRecapOpen(false)} labelledBy="recap-sheet-heading" variant="sheet">
          <div className="space-y-4">
            <WeeklyRecap id="recap-sheet-heading" recap={lastWeek} focus={recapFocus} />
            <button type="button" onClick={() => setRecapOpen(false)} className={cn(quietButtonClass, 'w-full')}>
              Close
            </button>
          </div>
        </Dialog>
      )}

      {/* Change subject: for today only (tomorrow's plan still starts from her weakest) */}
      <Dialog open={swapIndex !== null} onClose={() => setSwapIndex(null)} labelledBy="swap-heading" variant="sheet">
        <SwapList
          plan={plan}
          summary={summary}
          swapRow={rows.find((r) => r.index === swapIndex)}
          onClose={() => setSwapIndex(null)}
          onPick={(subject) => {
            if (swapIndex !== null) today.swap(swapIndex, subject)
            setSwapIndex(null)
          }}
        />
      </Dialog>
    </div>
  )
}

/** On a rest day: change her mind and make today a full day (the plan is made right away). */
function StudyAnywayButton({ settings, today }: { settings: StudySettings; today: Date }) {
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  async function studyToday() {
    const next = setDayMode(settings.studyDays, today, 'full', false, today)
    setSaving(true)
    setError(false)
    try {
      await saveStudyDays(next)
      queryClient.setQueryData(studySettingsOptions.queryKey, { ...settings, studyDays: next })
      void queryClient.invalidateQueries({ queryKey: studySettingsOptions.queryKey })
    } catch {
      setError(true)
    }
    setSaving(false)
  }
  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="rounded-xl bg-wrong-soft px-3 py-2 text-center text-sm font-semibold text-wrong">
          Couldn’t save. Check your internet connection, then try again.
        </p>
      )}
      <button type="button" onClick={studyToday} disabled={saving} className={cn(quietButtonClass, 'h-13 w-full')}>
        <ListChecks className="size-4 shrink-0" aria-hidden />
        {saving ? 'Making your plan…' : 'Study today anyway'}
      </button>
    </div>
  )
}

/** The Change subject sheet: every subject with its score; the other subjects already in the plan are left out. */
function SwapList({
  plan,
  summary,
  swapRow,
  onClose,
  onPick,
}: {
  plan: StudyPlan
  summary: SubjectSummary[]
  swapRow: PlanRow | undefined
  onClose: () => void
  onPick: (subject: SubjectSummary) => void
}) {
  const takenIds = new Set(plan.tasks.flatMap((t, i) => (isFocusTask(t) && i !== swapRow?.index ? [t.subjectId] : [])))
  const swapTask = swapRow && isFocusTask(swapRow.task) ? swapRow.task : null
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="swap-heading" className="font-heading text-lg font-bold">
            Change subject
          </h2>
          <p className="text-sm text-muted-foreground">Only for today. Tomorrow starts from your weakest again.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <ul className="divide-y-2 divide-secondary">
        {summary
          .filter((s) => !takenIds.has(s.subjectId))
          .map((s) => {
            const picked = swapTask?.subjectId === s.subjectId
            const note = reasonNote(reasonFor(s))
            return (
              <li key={s.subjectId}>
                <button
                  type="button"
                  aria-current={picked || undefined}
                  onClick={() => (picked ? onClose() : onPick(s))}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-1 py-2 text-left outline-none hover:bg-secondary/50 focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <span className={cn('min-w-0', picked && 'font-bold')}>{s.name}</span>
                  <span className={cn(tagClass, picked ? TONE_CLASS[note.tone] : 'border-ink/40 bg-secondary')}>
                    {s.accuracy === null || s.attempts === 0 ? 'Not tried' : `${Math.floor(s.accuracy * 100)}%`}
                    {picked && ' · picked'}
                  </span>
                </button>
              </li>
            )
          })}
      </ul>
    </div>
  )
}
