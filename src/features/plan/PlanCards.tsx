import { ArrowLeftRight, Check, ChevronRight, GraduationCap, Moon, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FROM_PLAN_PAGE, planTaskLink } from '@/lib/planLinks'
import { isFocusTask, type StudyPlan, type TomorrowPreview } from '@/lib/studyPlan'
import { cn } from '@/lib/utils'
import type { RecapRow } from './planRecap'
import { planCardClass } from './planStyles'
import { minutesFor, progressText, taskNow, taskShort, taskTitle, tomorrowLine, tomorrowRows, type PlanRow } from './planText'

// The main column of the Plan page. Every situation has the same shape: ONE big card for right now, then rows for
// what comes after it. The cards share the height left on the screen (flex-auto), so there is no empty gap under them.
// `md:tall:` = iPad held upright and big computer screens: there is room, so the words are bigger.

const TONE = {
  now: { card: 'bg-highlight-soft in-data-[theme=modern]:border-highlight', mark: 'bg-highlight', title: '' },
  rest: { card: 'border-rest bg-rest-soft', mark: 'border-rest bg-card text-rest', title: 'text-rest' },
} as const

/** The big card: what today is about. */
function BigCard({ tone, mark, top, title, text, children }: { tone: keyof typeof TONE; mark: ReactNode; top?: ReactNode; title: ReactNode; text: string; children?: ReactNode }) {
  return (
    <div className={cn(planCardClass, 'relative flex flex-auto items-start gap-3 p-4 md:items-center md:gap-4.5 md:px-6 md:py-5', TONE[tone].card)}>
      <span
        aria-hidden
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink font-heading text-lg font-bold md:size-13 md:text-xl md:tall:size-16 md:tall:text-2xl',
          TONE[tone].mark,
        )}
      >
        {mark}
      </span>
      <div className="min-w-0 flex-1">
        {top}
        <h2 className={cn('font-heading text-2xl leading-tight font-bold wrap-break-word md:text-3xl md:tall:text-4xl', TONE[tone].title)}>{title}</h2>
        <p className="mt-1 md:mt-1.5 md:tall:text-xl">{text}</p>
        {children}
      </div>
    </div>
  )
}

/** A row under the big card. `mark` = its number. `dashed` = not today (tomorrow's tasks). */
function Row({ mark, title, text, side, dashed = false, children }: { mark?: ReactNode; title: ReactNode; text: string; side?: ReactNode; dashed?: boolean; children?: ReactNode }) {
  return (
    <div
      className={cn(
        'relative flex min-h-18 flex-auto items-center gap-3 rounded-3xl px-4 py-3 md:min-h-20 md:gap-4 md:px-6',
        dashed ? 'border-2 border-dashed border-input' : 'border-[2.5px] border-ink bg-card shadow-toon',
      )}
    >
      {mark}
      <div className="min-w-0 flex-1">
        <p className="font-heading text-lg leading-snug font-bold wrap-break-word md:tall:text-2xl">{title}</p>
        <p className="text-sm text-muted-foreground md:text-base md:tall:text-lg">{text}</p>
        {children}
      </div>
      {side}
    </div>
  )
}

const numberClass = 'grid size-9 shrink-0 place-items-center rounded-full border-2 border-ink font-heading font-bold md:size-10 md:tall:size-12 md:tall:text-xl'

/** The whole card starts its task: the link covers the card, so a tap anywhere on it works. */
const cardLinkClass = 'outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-3 focus-visible:after:ring-ring/60'

function ChangeSubject({ onClick }: { onClick: () => void }) {
  return (
    // z-10: above the card's own link, so it gets its own taps.
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className="relative z-10 -mb-2 -ml-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 md:tall:text-lg"
    >
      <ArrowLeftRight className="size-4 shrink-0" aria-hidden />
      Change subject
    </button>
  )
}

/** Today's tasks in order: done ones slim, the one she's on big, the rest as rows. Any of them can be started. */
export function TaskList({ plan, rows, currentIndex, onSwap }: { plan: StudyPlan; rows: PlanRow[]; currentIndex: number; onSwap: (index: number) => void }) {
  const started = rows.some((r) => r.done > 0)
  return (
    <ol aria-label="Today’s tasks" className="flex flex-auto flex-col gap-3">
      {rows.map((row) => {
        const { task, index, items, done, complete } = row
        if (complete) {
          return (
            <li key={index} className="flex min-h-13 shrink-0 items-center gap-3 px-4 md:gap-4 md:px-6">
              <span aria-hidden className={cn(numberClass, 'border-correct bg-correct text-white')}>
                <Check className="size-5" strokeWidth={3} />
              </span>
              <p className="min-w-0 flex-1 font-heading text-lg leading-snug font-bold wrap-break-word text-correct md:tall:text-2xl">{taskTitle(task)}</p>
              <span className="text-sm text-muted-foreground md:text-base">Done</span>
            </li>
          )
        }
        const minutes = minutesFor(task, items - done)
        const time = minutes === null ? 'Full exam' : `${minutes} min`
        // Changing the subject would throw away what she has done of this task, so only before starting it.
        const swap = isFocusTask(task) && done === 0 ? <ChangeSubject onClick={() => onSwap(index)} /> : null
        const title = (
          <Link to={planTaskLink(task, items - done)} state={FROM_PLAN_PAGE} className={cardLinkClass}>
            {taskTitle(task)}
          </Link>
        )
        return (
          <li key={index} aria-current={index === currentIndex ? 'step' : undefined} className="flex flex-auto flex-col">
            {index === currentIndex ? (
              <BigCard
                tone="now"
                mark={index + 1}
                top={
                  <p className="flex justify-between gap-2 text-sm font-bold text-primary-deep md:text-base md:tall:text-lg">
                    <span>Do this now</span>
                    <span className="whitespace-nowrap">{time}</span>
                  </p>
                }
                title={title}
                text={taskNow(row, plan, started)}
              >
                {done > 0 && (
                  <div className="mt-3 max-w-md">
                    <div aria-hidden className="h-2.5 overflow-hidden rounded-full border-[1.5px] border-ink bg-card">
                      <div className="h-full bg-highlight" style={{ width: `${Math.min(100, (done / items) * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-sm font-bold tabular-nums md:text-base">{progressText(row)}</p>
                  </div>
                )}
                {swap}
              </BigCard>
            ) : (
              <Row
                mark={
                  <span aria-hidden className={cn(numberClass, 'bg-secondary')}>
                    {index + 1}
                  </span>
                }
                title={title}
                text={done > 0 ? progressText(row) : taskShort(task, plan)}
                side={
                  <span className="flex shrink-0 items-center gap-1 text-sm whitespace-nowrap text-muted-foreground md:gap-2 md:text-base md:tall:text-lg">
                    {time}
                    <ChevronRight className="size-5" aria-hidden />
                  </span>
                }
              >
                {swap}
              </Row>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** "Tomorrow" under a light or rest day's card. */
export function TomorrowList({ preview }: { preview: TomorrowPreview }) {
  return (
    <section aria-labelledby="tomorrow-heading" className="flex flex-auto flex-col gap-3">
      <h2 id="tomorrow-heading" className="mt-1 font-heading text-lg font-bold">
        Tomorrow
      </h2>
      {tomorrowRows(preview).map((row) => (
        <Row key={row.title} dashed title={row.title} text={row.detail} />
      ))}
    </section>
  )
}

const bigIcon = (Icon: LucideIcon) => <Icon className="size-5 md:size-6 md:tall:size-8" />

/** Today is a rest day (her choice in "This week"). */
export function RestCard() {
  return <BigCard tone="rest" mark={bigIcon(Moon)} title="Rest today" text="No tasks, and your streak stays safe. A rest helps what you learned settle in." />
}

const EXAM_TIPS = [
  { title: 'Bring your permit and a valid ID', text: 'Check your bag before you leave.' },
  { title: 'Eat first, and go early', text: 'Give yourself time for traffic.' },
  { title: 'Read each question twice', text: 'Watch for words like “not” and “except”.' },
]

/** Exam day: no tasks, only what helps that morning. */
export function ExamDay() {
  return (
    <>
      <BigCard tone="now" mark={bigIcon(GraduationCap)} title="Good luck today!" text="No tasks. You did the work, now trust it." />
      {EXAM_TIPS.map((tip) => (
        <Row key={tip.title} title={tip.title} text={tip.text} />
      ))}
    </>
  )
}

/** All done: what moved today, one line per task, and a peek at tomorrow (a reason to come back). */
export function LearnedCard({ rows, preview }: { rows: RecapRow[]; preview: TomorrowPreview | null }) {
  return (
    <>
      <section aria-labelledby="learned-heading" className={cn(planCardClass, 'flex flex-auto flex-col overflow-hidden')}>
        <div className="flex items-center gap-3 bg-correct-soft p-4 md:gap-4.5 md:px-6 md:py-5">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-correct bg-correct text-white md:size-13 md:tall:size-16">
            <Check className="size-5 md:size-6 md:tall:size-8" strokeWidth={3} />
          </span>
          <div>
            <h2 id="learned-heading" className="font-heading text-2xl leading-tight font-bold text-correct md:text-3xl md:tall:text-4xl">
              Done for today
            </h2>
            <p className="md:tall:text-xl">Here’s what you learned.</p>
          </div>
        </div>
        <ul className="flex flex-auto flex-col">
          {rows.map((row, i) => (
            <li key={i} className="flex flex-auto items-center gap-3 border-t px-4 py-3 md:px-6">
              <div className="min-w-0 flex-1">
                <p className="font-heading text-lg leading-snug font-bold wrap-break-word md:tall:text-xl">{row.title}</p>
                <p className="text-sm text-muted-foreground md:text-base">{row.detail}</p>
              </div>
              {row.kind === 'topic' && row.to !== null && (
                <p className="shrink-0 font-heading text-lg font-bold whitespace-nowrap tabular-nums md:tall:text-2xl">
                  {/* Same number as this morning: show it once, not "10% → 10%". */}
                  {(row.from === null || Math.floor(row.from * 100) !== Math.floor(row.to * 100)) && (
                    <>
                      <span className="text-muted-foreground">{row.from === null ? 'new' : `${Math.floor(row.from * 100)}%`}</span>
                      <span aria-hidden className="text-muted-foreground"> → </span>
                      <span className="sr-only"> to </span>
                    </>
                  )}
                  <span className={row.from === null || row.to >= row.from ? 'text-correct' : 'text-foreground'}>{Math.floor(row.to * 100)}%</span>
                </p>
              )}
              {row.kind === 'fixed' && <p className="shrink-0 font-heading text-lg font-bold whitespace-nowrap text-correct tabular-nums md:tall:text-2xl">{row.score}</p>}
            </li>
          ))}
        </ul>
      </section>
      {preview && (
        <p className="shrink-0 rounded-3xl border-2 border-dashed border-input px-4 py-3 md:px-6 md:py-4 md:tall:text-lg">
          <span className="font-bold">Tomorrow:</span> {tomorrowLine(preview)}
        </p>
      )}
    </>
  )
}
