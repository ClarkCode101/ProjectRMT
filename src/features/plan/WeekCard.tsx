import { useQueryClient } from '@tanstack/react-query'
import { BookOpen, Check, Feather, GraduationCap, ListChecks, Minus, Moon, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { saveStudyDays, studySettingsOptions, type StudySettings } from '@/features/settings/api'
import { localDateKey } from '@/lib/activity'
import { canRest, MAX_REST_DAYS, otherRestDays, setDayMode, type DayMode, type StudyDays } from '@/lib/studyDays'
import { LIGHT_COUNT } from '@/lib/studyPlan'
import { cn } from '@/lib/utils'
import { planCardClass, quietButtonClass } from './planStyles'
import type { TileState, WeekTile } from './planWeek'

const weekday = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long' })
const shortDay = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short' })
/** "Saturday, Sunday and Wednesday" */
const listOf = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)

/** How each day's circle looks. */
const TILE_LOOK: Record<TileState, string> = {
  done: 'border-correct bg-correct text-white',
  some: 'border-correct bg-card text-correct',
  none: 'border-dashed border-input bg-card text-muted-foreground',
  rest: 'border-rest bg-rest-soft text-rest',
  today: 'border-ink bg-highlight',
  planned: 'border-input bg-card',
  exam: 'border-foreground bg-foreground text-white',
}

/** Inside the circle: an icon for what she did (or chose), else the date. */
function TileMark({ tile }: { tile: WeekTile }) {
  const className = 'size-4.5'
  if (tile.state === 'exam') return <GraduationCap className={className} />
  // A day she only read in the Study Room: a book, so it's clear what she did.
  if (tile.read) return <BookOpen className={className} />
  if (tile.state === 'done' || tile.state === 'some') return <Check className={className} strokeWidth={3} />
  if (tile.state === 'none') return <Minus className={className} strokeWidth={3} />
  if (tile.mode === 'rest') return <Moon className={className} />
  if (tile.mode === 'light') return <Feather className={className} />
  return tile.date.getDate()
}

/**
 * "This week": seven days, Monday to Sunday. The app picks WHAT to study; here she picks WHEN:
 * tap today or a day ahead to make it a full, light or rest day.
 */
export function WeekCard({
  tiles,
  settings,
  today,
  todayDone,
  started,
  onRecap,
}: {
  tiles: WeekTile[]
  settings: StudySettings
  today: Date
  /** today's plan is finished: a green check, like the days before */
  todayDone: boolean
  /** she has started today's plan (then today stays as it is) */
  started: boolean
  /** shows "Last week's recap" (after she closed it on the page) */
  onRecap?: () => void
}) {
  const [open, setOpen] = useState<WeekTile | null>(null)
  const todayKey = localDateKey(today)
  return (
    <section aria-labelledby="week-heading" className={cn(planCardClass, '@container p-4 pb-2 md:px-5')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 id="week-heading" className="font-heading text-lg leading-tight font-bold">
            This week
          </h2>
          <p className="text-sm text-muted-foreground">Tap for light or rest</p>
        </div>
        {onRecap && (
          <button
            type="button"
            onClick={onRecap}
            aria-haspopup="dialog"
            aria-label="Last week’s recap"
            className="-my-3 rounded-md py-3 text-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            Last week<span className="hidden @lg:inline">’s recap</span>
          </button>
        )}
      </div>
      <ol className="mt-2 grid grid-cols-7">
        {tiles.map((tile) => (
          <li key={tile.key} className="min-w-0">
            <Day tile={tile} isToday={tile.key === todayKey} done={todayDone && tile.key === todayKey} onOpen={() => setOpen(tile)} />
          </li>
        ))}
      </ol>

      <Dialog open={open !== null} onClose={() => setOpen(null)} labelledBy="day-heading" variant="sheet">
        {open && (
          <DaySheet
            // A new sheet (fresh choices) for each day she opens.
            key={open.key}
            tile={open}
            settings={settings}
            today={today}
            locked={open.state === 'today' && started}
            onClose={() => setOpen(null)}
          />
        )}
      </Dialog>
    </section>
  )
}

function Day({ tile, isToday, done, onOpen }: { tile: WeekTile; isToday: boolean; done: boolean; onOpen: () => void }) {
  const chosenRest = tile.mode === 'rest' && (tile.state === 'today' || tile.state === 'planned')
  const look = TILE_LOOK[done ? 'done' : chosenRest ? 'rest' : tile.state]
  const body = (
    <>
      <span className={cn('text-xs @sm:text-sm', isToday ? 'font-bold' : 'text-muted-foreground')}>{isToday ? 'Today' : shortDay(tile.date)}</span>
      <span aria-hidden className={cn('grid size-9 place-items-center rounded-full border-2 font-heading font-bold tabular-nums @lg:size-10', look)}>
        {done ? <Check className="size-4.5" strokeWidth={3} /> : <TileMark tile={tile} />}
      </span>
    </>
  )
  const box = 'flex w-full flex-col items-center gap-1 rounded-xl py-1.5'
  const name = `${isToday ? 'Today, ' : ''}${weekday(tile.date)} ${tile.date.getDate()}: ${tile.label}`
  if (!tile.editable) {
    return (
      <div className={box} aria-label={name} role="group">
        {body}
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${name}. Change this day`}
      className={cn(box, 'outline-none hover:bg-secondary/60 focus-visible:ring-3 focus-visible:ring-ring/60')}
    >
      {body}
    </button>
  )
}

/** Tap a day: full, light or rest, for that day only or every week. */
function DaySheet({ tile, settings, today, locked, onClose }: { tile: WeekTile; settings: StudySettings; today: Date; locked: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const days = settings.studyDays
  const [mode, setMode] = useState<DayMode>(tile.mode)
  // "Every Saturday" starts ticked when the day follows a weekly choice that isn't the usual full day.
  const [every, setEvery] = useState(days.dates[tile.key] === undefined && days.weekly[tile.date.getDay()] !== 'full')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  const restOk = canRest(days, tile.date, every)
  const otherRests = otherRestDays(days, tile.date)
  const isToday = tile.state === 'today'
  const title = `${isToday ? 'Today, ' : ''}${weekday(tile.date)}, ${tile.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`

  async function save() {
    const next: StudyDays = setDayMode(days, tile.date, mode, every, today)
    setSaving(true)
    setError(false)
    try {
      await saveStudyDays(next)
      // Show it right away (the plan reads the settings), then check with the server.
      queryClient.setQueryData(studySettingsOptions.queryKey, { ...settings, studyDays: next })
      void queryClient.invalidateQueries({ queryKey: studySettingsOptions.queryKey })
      onClose()
    } catch {
      setError(true)
      setSaving(false)
    }
  }

  const options: { value: DayMode; icon: LucideIcon; iconClass: string; title: string; about: string; disabled?: boolean }[] = [
    { value: 'full', icon: ListChecks, iconClass: 'bg-highlight', title: 'Full day', about: `The usual 3 tasks · your daily goal of ${settings.dailyTarget}` },
    { value: 'light', icon: Feather, iconClass: 'bg-primary/10 text-primary-deep', title: 'Light day', about: `One small task: ${LIGHT_COUNT} questions · about 10 min` },
    {
      value: 'rest',
      icon: Moon,
      iconClass: 'bg-rest-soft text-rest',
      title: 'Rest',
      about: restOk
        ? 'No tasks. Your streak stays safe.'
        : otherRests.length >= MAX_REST_DAYS
          ? `You already rest on ${listOf(otherRests.map(weekday))} this week. Up to ${MAX_REST_DAYS} a week keeps the streak safe.`
          : `Every week would have more than ${MAX_REST_DAYS} rest days. Up to ${MAX_REST_DAYS} a week keeps the streak safe.`,
      disabled: !restOk,
    },
  ]
  // Ticking "every week" can make rest allowed or not; never leave a choice that can't be saved.
  const chosen = mode === 'rest' && !restOk ? null : mode

  return (
    <div className="space-y-3">
      <div>
        <h2 id="day-heading" className="font-heading text-xl font-bold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{locked ? 'You’ve started today’s plan, so today stays as it is. You can change the days ahead.' : 'How much do you want to study that day?'}</p>
      </div>

      <fieldset disabled={locked || saving} className="space-y-2">
        <legend className="sr-only">How much to study</legend>
        {options.map((o) => {
          const Icon = o.icon
          const selected = chosen === o.value
          return (
            <label
              key={o.value}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/40',
                selected && 'border-[2.5px] border-ink bg-highlight-soft shadow-toon-sm',
                (o.disabled || locked) && 'cursor-not-allowed opacity-60',
              )}
            >
              <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink', o.iconClass)}>
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{o.title}</span>
                <span className="block text-sm text-muted-foreground">{o.about}</span>
              </span>
              <input
                type="radio"
                name="day-mode"
                value={o.value}
                checked={selected}
                disabled={o.disabled}
                onChange={() => setMode(o.value)}
                className="size-5 shrink-0 accent-ink"
              />
            </label>
          )
        })}
        <label className="flex cursor-pointer items-center gap-2.5 px-1 pt-1 text-sm">
          <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} className="size-5 accent-ink" />
          Every {weekday(tile.date)}
        </label>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm font-semibold text-wrong">
          Couldn’t save. Check your internet connection, then try again.
        </p>
      )}

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 pt-1">
        <button type="button" onClick={onClose} className={quietButtonClass}>
          {locked ? 'Close' : 'Cancel'}
        </button>
        {!locked && (
          <button type="button" onClick={save} disabled={saving || chosen === null} className={cn(heroButtonClass, 'h-11 text-base sm:flex sm:w-full')}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
      </div>
    </div>
  )
}
