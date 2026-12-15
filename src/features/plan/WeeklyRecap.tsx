import type { FocusTask } from '@/lib/studyPlan'
import { readLabel } from '@/lib/studyRoom/readingDays'
import { cn } from '@/lib/utils'
import { recapHeadline, recapTip, signedDelta, type WeekRecap } from '@/lib/weeklyRecap'
import { planCardClass } from './planStyles'
import { shortName } from './planText'

/** "Nov 16 – 22", or "Nov 30 – Dec 6" across two months. */
function weekRange(recap: WeekRecap): string {
  const from = recap.days[0].date
  const to = recap.days[6].date
  const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' })
  return from.getMonth() === to.getMonth() ? `${month(from)} ${from.getDate()} – ${to.getDate()}` : `${month(from)} ${from.getDate()} – ${month(to)} ${to.getDate()}`
}

function Stat({ value, label, note, good = false }: { value: string; label: string; note?: string | null; good?: boolean }) {
  return (
    <li className="px-4 py-2.5 @2xl:px-6">
      <span className="block font-heading text-2xl leading-tight font-bold whitespace-nowrap tabular-nums @2xl:text-3xl">{value}</span>
      <span className="block text-sm text-muted-foreground">{label}</span>
      {note && <span className={cn('block text-sm font-bold', good ? 'text-correct' : 'text-muted-foreground')}>{note}</span>}
    </li>
  )
}

/**
 * "Your week": last week at a glance (from her answers), compared with the week before, and this week's focus.
 * On the Plan page the first time she opens it in a new week, in the place of today's tasks (the buttons are in the
 * page's bottom bar). After that, from "Last week's recap" on This week, in a sheet.
 */
export function WeeklyRecap({
  recap,
  focus,
  id = 'recap-heading',
}: {
  recap: WeekRecap
  /** what today's plan works on first (its subject and topic) */
  focus: FocusTask | null
  id?: string
}) {
  const max = Math.max(1, ...recap.days.map((d) => d.answered))
  const pct = (rate: number) => Math.round(rate * 100)
  const tip = recapTip(recap)
  const points = recap.accuracy !== null && recap.prevAccuracy !== null ? pct(recap.accuracy) - pct(recap.prevAccuracy) : null

  return (
    <section aria-labelledby={id} className={cn(planCardClass, '@container flex flex-auto flex-col overflow-hidden')}>
      <div className="bg-correct-soft p-4 @lg:px-6">
        <p className="font-bold text-primary-deep">Last week, {weekRange(recap)}</p>
        <h2 id={id} className="font-heading text-2xl leading-tight font-bold text-correct @lg:text-3xl">
          {recapHeadline(recap)}
        </h2>
        {focus && (
          <p className="mt-1">
            This week’s focus:{' '}
            <span className="font-bold">
              {shortName(focus.code, focus.name)}
              {focus.topicName && `, ${focus.topicName}`}
            </span>
          </p>
        )}
      </div>

      <ul className="grid grid-cols-2 border-t @lg:grid-cols-4">
        <Stat
          value={String(recap.answered)}
          label="answered"
          note={recap.prevAnswered === 0 ? null : recap.answered === recap.prevAnswered ? 'same as before' : `${signedDelta(recap.answered, recap.prevAnswered)} questions`}
          good={recap.answered > recap.prevAnswered}
        />
        <Stat
          value={recap.accuracy === null ? '–' : `${pct(recap.accuracy)}%`}
          label="right"
          note={points === null ? null : points === 0 ? 'same as before' : `${points > 0 ? '+' : '−'}${Math.abs(points)} points`}
          good={points !== null && points > 0}
        />
        <Stat value={String(recap.fixed)} label={recap.fixed === 1 ? 'mistake fixed' : 'mistakes fixed'} />
        <Stat value={`${recap.streak} ${recap.streak === 1 ? 'day' : 'days'}`} label="streak" />
      </ul>

      {/* One bar per day: green = studied, blue = a light day, dashed purple = a rest day she kept, a thin line = no study. */}
      <ol className="grid min-h-32 flex-auto grid-cols-7 gap-2 border-t px-4 pt-4 pb-3 @lg:gap-3 @lg:px-6" aria-label="Answers per day">
        {recap.days.map((d) => {
          const restKept = d.mode === 'rest' && d.answered === 0 && d.read === 0
          const name = d.date.toLocaleDateString('en-US', { weekday: 'short' })
          return (
            <li key={d.key} className="flex flex-col gap-1 text-center text-xs text-muted-foreground @lg:text-sm">
              <span className="sr-only">
                {name}: {restKept ? 'rest day' : d.answered === 0 && d.read > 0 ? readLabel(d.read).toLowerCase() : `${d.answered} answered`}
              </span>
              {/* The bar is placed inside this box, so its height can be a share of whatever room there is. */}
              <span aria-hidden className="relative flex-auto">
                <span
                  className={cn(
                    'absolute inset-x-0 bottom-0 rounded-t-lg rounded-b-sm',
                    restKept ? 'h-6 border-2 border-dashed border-rest bg-rest-soft' : d.answered === 0 ? 'h-1 bg-input' : d.mode === 'light' ? 'bg-primary' : 'bg-correct',
                  )}
                  style={!restKept && d.answered > 0 ? { height: `${Math.max(8, (d.answered / max) * 100)}%` } : undefined}
                />
              </span>
              <span aria-hidden>{name}</span>
            </li>
          )
        })}
      </ol>

      {/* Reading in the Study Room: only in a week she read. Those days also count toward the streak above. */}
      {(recap.readSeconds > 0 || tip) && (
        <div className="space-y-1 border-t px-4 py-3 @lg:px-6">
          {recap.readSeconds > 0 && <p>Plus {readLabel(recap.readSeconds).replace(/^Read /, '')} reading in the Study Room.</p>}
          {tip && <p>{tip}</p>}
        </div>
      )}
    </section>
  )
}
