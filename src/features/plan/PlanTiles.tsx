import { Check, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Dialog } from '@/components/Dialog'
import { daysUntil } from '@/lib/planner'
import { dateFromKey } from '@/lib/studyDays'
import { addDays, MISTAKE_STEPS, mistakeLadder, phaseFor, SIMULATE_FROM_DAYS, STRENGTHEN_FROM_DAYS, type Phase, type PlanAttempt } from '@/lib/studyPlan'
import { cn } from '@/lib/utils'
import { planCardClass, quietButtonClass } from './planStyles'
import { PHASE_ABOUT, PHASE_LABEL } from './planText'

// The two small cards under "This week": one number each, and (from a tablet up) three plain lines.
// Tapping one opens the rest. They only inform; the thing to do is always in the main column.

const tileClass = cn(planCardClass, 'flex w-full flex-auto flex-col p-4 text-left md:px-5 wide:py-3 wide:tall:py-4')
const tappable = 'outline-none hover:brightness-[0.98] focus-visible:ring-3 focus-visible:ring-ring/60'
const shortDate = (key: string) => dateFromKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

function TileHead({ title, opens = true }: { title: string; opens?: boolean }) {
  return (
    <span className="flex items-center justify-between gap-2 font-heading text-lg leading-tight font-bold">
      {title}
      {opens && <ChevronRight className="size-4.5 shrink-0 text-muted-foreground" aria-hidden />}
    </span>
  )
}

function BigNumber({ value, label }: { value: ReactNode; label?: string }) {
  return (
    <span className="mt-1.5 flex items-baseline gap-1.5">
      <span className="font-heading text-3xl leading-none font-bold tabular-nums">{value}</span>
      {label && <span className="text-sm text-muted-foreground">{label}</span>}
    </span>
  )
}

type Line = { label: string; detail?: string; value: ReactNode; strong?: boolean }

/** `wideOnly`: just on two columns, where the tile is tall (a new member's tiles would be mostly empty there). */
function TileLines({ lines, wideOnly = false }: { lines: Line[]; wideOnly?: boolean }) {
  return (
    <span className={cn('mt-2.5 hidden flex-auto flex-col', wideOnly ? 'wide:flex' : 'md:flex')}>
      {lines.map((l) => (
        <span key={l.label} className={cn('flex flex-auto items-center justify-between gap-2 border-t py-1.5 text-sm wide:py-1 wide:tall:py-1.5', l.strong ? 'font-bold' : 'text-muted-foreground')}>
          <span>{l.label}</span>
          <span className="text-right tabular-nums">{l.value}</span>
        </span>
      ))}
    </span>
  )
}

/** A tile that opens a sheet with the full story. */
function TileSheet({ id, title, about, rows, children }: { id: string; title: string; about: string; rows: Line[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={cn(tileClass, tappable)}>
        {children}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy={id} variant="sheet">
        <h2 id={id} className="font-heading text-xl font-bold">
          {title}
        </h2>
        <p className="mt-0.5 text-muted-foreground">{about}</p>
        <ul className="mt-2">
          {rows.map((r) => (
            <li key={r.label} className="flex min-h-12 items-center justify-between gap-3 border-b py-2">
              <span>
                <span className="block font-bold">{r.label}</span>
                {r.detail && <span className="block text-sm text-muted-foreground">{r.detail}</span>}
              </span>
              <span className={cn('shrink-0 text-right tabular-nums', r.strong ? 'font-bold' : 'text-muted-foreground')}>{r.value}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setOpen(false)} className={cn(quietButtonClass, 'mt-4 w-full')}>
          Close
        </button>
      </Dialog>
    </>
  )
}

const PHASES: Phase[] = ['build', 'strengthen', 'simulate']

/** Days left, and the three phases with "You are here". No exam date (or it passed): the way to set one. */
export function RoadTile({ examDate, now }: { examDate: string | null; now: Date }) {
  // From her settings, not today's saved plan: a date she just set shows right away.
  const daysLeft = examDate ? daysUntil(examDate, now) : null
  const phase = phaseFor(daysLeft)
  if (!examDate || daysLeft === null || !phase) {
    return (
      <Link to="/settings" className={cn(tileClass, tappable)}>
        <TileHead title="Road to the exam" />
        <span className="mt-1.5 text-lg font-semibold text-primary">{examDate ? 'Set your next exam date' : 'Set your exam date'}</span>
        <span className="text-sm text-muted-foreground">Your plan changes as it gets closer.</span>
        <TileLines
          wideOnly
          lines={[
            { label: PHASE_LABEL.build, value: PHASE_ABOUT.build },
            { label: PHASE_LABEL.strengthen, value: PHASE_ABOUT.strengthen },
            { label: PHASE_LABEL.simulate, value: PHASE_ABOUT.simulate },
          ]}
        />
      </Link>
    )
  }
  const at = PHASES.indexOf(phase)
  const startDay: Record<Phase, string> = { build: '', strengthen: addDays(examDate, -STRENGTHEN_FROM_DAYS), simulate: addDays(examDate, -SIMULATE_FROM_DAYS) }
  const lines = PHASES.map((p, i): Line => {
    const past = i < at || daysLeft === 0
    return {
      label: PHASE_LABEL[p],
      detail: PHASE_ABOUT[p],
      strong: i === at && !past,
      value: past ? (
        <>
          <Check className="size-4.5 text-correct" strokeWidth={3} aria-hidden />
          <span className="sr-only">Done</span>
        </>
      ) : i === at ? (
        'You are here'
      ) : (
        `From ${shortDate(startDay[p])}`
      ),
    }
  })
  return (
    <TileSheet id="road-heading" title="Road to the exam" about={daysLeft === 0 ? 'Your exam is today.' : `Your exam is on ${shortDate(examDate)}.`} rows={lines}>
      <TileHead title="Road to the exam" />
      {daysLeft === 0 ? <BigNumber value="Today" /> : <BigNumber value={daysLeft} label={daysLeft === 1 ? 'day left' : 'days left'} />}
      <TileLines lines={lines} />
    </TileSheet>
  )
}

/**
 * Past mistakes still waiting, how many are in the next plan, and how many are fixed. `next` = that plan's share
 * (null: no plan ahead, as on exam day). How many wait at each step (1, 3, 7, 14 days) is in the sheet.
 */
export function MistakesTile({ attempts, next }: { attempts: readonly PlanAttempt[]; next: { when: 'today' | 'tomorrow'; count: number } | null }) {
  const { waiting, fixed } = mistakeLadder(attempts)
  const total = waiting.reduce((sum, n) => sum + n, 0)
  if (total + fixed === 0) {
    return (
      <div className={tileClass}>
        <TileHead title="Past mistakes" opens={false} />
        <BigNumber value={0} />
        <span className="mt-1.5 text-sm text-muted-foreground">Questions you miss come back here.</span>
        <TileLines
          wideOnly
          lines={[
            { label: 'You miss one', value: 'Back after 1 day' },
            { label: 'You get it right', value: 'Waits 3, 7, 14 days' },
            { label: 'Right every time', value: 'Fixed for good' },
          ]}
        />
      </div>
    )
  }
  const lines: Line[] = [
    ...(next ? [{ label: next.when === 'today' ? 'In today’s plan' : 'In tomorrow’s plan', value: next.count, strong: true }] : []),
    { label: 'Coming back later', value: Math.max(0, total - (next?.count ?? 0)) },
    { label: 'Fixed for good', value: fixed },
  ]
  const steps: Line[] = waiting.map((n, i) => ({ label: `Back after ${MISTAKE_STEPS[i]} ${MISTAKE_STEPS[i] === 1 ? 'day' : 'days'}`, value: n }))
  return (
    <TileSheet
      id="mistakes-heading"
      title="Past mistakes"
      about="A question you miss comes back after 1 day. Each time you get it right, it waits longer: 3, 7, then 14 days. Right after 14 days, and it’s fixed."
      rows={[...steps, { label: 'Fixed for good', value: fixed, strong: true }]}
    >
      <TileHead title="Past mistakes" />
      <BigNumber value={total} label="waiting" />
      <TileLines lines={lines} />
    </TileSheet>
  )
}
