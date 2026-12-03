import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Check, CircleAlert, CloudUpload, Copy, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useId, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { Dialog } from '@/components/Dialog'
import { FullPageMessage } from '@/components/FullPageMessage'
import { ShareKey } from '@/components/InstallHint'
import { PageHeader } from '@/components/dashboard'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/authContext'
import { WhatsNewSheet } from '@/features/home/WhatsNewSheet'
import { WHATS_NEW, type WhatsNew } from '@/lib/whatsNew'
import { useNavigate } from 'react-router'
import { adminResetPassword, deleteMember, initials, lastStudiedLabel, listMembers, makeTempPassword, setMemberAccess, signInMethod, type Member } from '@/lib/access'
import { isIosDevice, useInstall } from '@/lib/install'
import { downloadBank, useBankStatus } from '@/lib/offline/bank'
import { clearOutbox, usePendingAnswerCount } from '@/lib/offline/outbox'
import { useOnline } from '@/lib/offline/useOfflineSync'
import { countdownLabel, daysUntil, isValidDate } from '@/lib/planner'
import { canUsePush, loadNewsPushStatus, loadPushState, pickPushSupport, sendNewsPreview, sendNewsPush, sendTestPush, turnOffPush, turnOnPush } from '@/lib/push'
import { newsPushMessage } from '@/lib/whatsNew'
import {
  changePassword,
  firstName,
  MIN_PASSWORD_LENGTH,
  passwordProblem,
  saveFirstName,
  type PasswordChangeError,
} from '@/lib/profile'
import { applyTheme, readTheme, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { DAILY_TARGET_CHOICES, resetProgress, saveStudySettings, useStudySettings, type StudySettings } from './api'

// Layout: like the iPad Settings app, in the lab-report look. Settings are grouped
// (Account / Study plan / This device), one row per setting: label, current value, and an
// "Edit" that opens a small form right under that row. Every row saves on its own, so
// there's no page-wide "Save changes" to wonder about. Only one row is open at a time.

/** Which row's form is open. */
type Editing = 'name' | 'exam' | 'password' | null

const INPUT_CLASS =
  'h-12 w-full rounded-xl border-2 border-ink/80 bg-card px-3 text-base outline-none focus-visible:border-ink focus-visible:ring-3 focus-visible:ring-ring/40'

/** A group: small caps heading on the page, then a white "sticker" sheet (ink outline) with its rows split by dashed rules. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 px-1 text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
        {title}
      </h2>
      <div className="divide-y-2 divide-dashed divide-border overflow-hidden rounded-3xl border-[2.5px] border-ink bg-card shadow-toon">{children}</div>
    </section>
  )
}

/**
 * One setting. Big screens: label | value | action in a line. Phones: label and action on top, value under.
 * `children` (the open form) sits under the value column, so the fields line up with what they change.
 */
function Row({
  label,
  hint,
  value,
  action,
  children,
}: {
  label: string
  hint?: string
  value: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="px-5 py-3">
      <div className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
        <div className="col-start-1 row-start-1">
          <p className="font-semibold">{label}</p>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        <div className="col-span-2 row-start-2 text-muted-foreground sm:col-span-1 sm:col-start-2 sm:row-start-1">{value}</div>
        {action && <div className="col-start-2 row-start-1 justify-self-end sm:col-start-3">{action}</div>}
      </div>
      {children && <div className="pt-2 pb-3 sm:pl-52">{children}</div>}
    </div>
  )
}

/** The blue text button on the right of a row (Edit, Cancel, Update now…). */
function RowButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'h-11 rounded-xl px-3 font-heading font-semibold text-primary hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:text-muted-foreground disabled:hover:bg-transparent',
        className,
      )}
      {...props}
    />
  )
}

/** The value of a row, in ink (not gray), when there's something set. */
function Strong({ children }: { children: ReactNode }) {
  return <span className="font-heading text-lg font-bold text-foreground">{children}</span>
}

/** Green "Saved" after a row saves. */
function SavedNote({ children = 'Saved' }: { children?: ReactNode }) {
  return (
    <span role="status" className="ml-2 inline-flex items-center gap-1 text-sm font-semibold text-correct">
      <Check className="size-4" aria-hidden />
      {children}
    </span>
  )
}

const SAVE_FAILED = 'Couldn’t save. Check your internet connection and try again.'

/* ---------------------------------- Account ---------------------------------- */

function NameRow({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  // Her name is saved on her login account, not with the study settings (see lib/profile.ts).
  const saved = firstName(useAuth().session?.user) ?? ''
  const [name, setName] = useState(saved)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  function toggle() {
    setName(saved)
    setStatus('idle')
    onToggle(!open)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setStatus('saving')
    try {
      await saveFirstName(name)
      // her shared books on Community show this name (read live, migration 0011)
      void queryClient.invalidateQueries({ queryKey: ['community'] })
      setStatus('saved')
      onToggle(false)
    } catch {
      setStatus('error')
    }
  }

  return (
    <Row
      label="Name"
      value={
        <>
          {saved ? <Strong>{saved}</Strong> : 'Not set'}
          {status === 'saved' && !open && <SavedNote />}
        </>
      }
      action={
        <RowButton aria-expanded={open} onClick={toggle}>
          {open ? 'Cancel' : 'Edit'}
        </RowButton>
      }
    >
      {open && (
        <form onSubmit={handleSubmit} className="max-w-md space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="first-name" className="block text-sm font-semibold">
              First name or nickname
            </label>
            <input
              id="first-name"
              value={name}
              maxLength={40}
              autoComplete="given-name"
              autoFocus
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASS}
            />
            <p className="text-sm text-muted-foreground">Home greets you with it.</p>
          </div>
          {status === 'error' && (
            <p role="alert" className="text-sm text-destructive">
              {SAVE_FAILED}
            </p>
          )}
          <Button type="submit" className="h-11 rounded-xl px-5 font-heading font-bold" disabled={name.trim() === saved || status === 'saving'}>
            {status === 'saving' ? 'Saving…' : 'Save'}
          </Button>
        </form>
      )}
    </Row>
  )
}

/** A password box with a show/hide button, like the one on the login page. */
function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  describedBy,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  autoFocus?: boolean
  describedBy?: string
}) {
  const [shown, setShown] = useState(false)
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-describedby={describedBy}
          className={cn(INPUT_CLASS, 'pr-12')}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={shown}
          className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
      </div>
    </div>
  )
}

const PASSWORD_ERRORS: Record<PasswordChangeError, string> = {
  'wrong-current': 'Your current password isn’t right. Try again.',
  weak: 'That password is too easy to guess. Try a longer one.',
  failed: 'Couldn’t change your password. Check your internet connection and try again.',
}

/** Change password: checks the current one first (lib/profile.ts), can log out her other devices. */
function PasswordRow({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const email = useAuth().session?.user.email ?? ''
  const online = useOnline()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [signOutOthers, setSignOutOthers] = useState(true)
  const [tried, setTried] = useState(false) // only point out problems after she presses the button
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | PasswordChangeError>('idle')

  const problem = passwordProblem(current, next, confirm)

  function toggle() {
    setCurrent('')
    setNext('')
    setConfirm('')
    setTried(false)
    setStatus('idle')
    onToggle(!open)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (problem || !online) return
    setStatus('saving')
    const error = await changePassword(email, current, next, signOutOthers)
    if (error) {
      setStatus(error)
      return
    }
    setCurrent('')
    setNext('')
    setConfirm('')
    setStatus('done')
    onToggle(false)
  }

  const errorText = !online
    ? 'Connect to the internet to change your password.'
    : tried && problem
      ? problem
      : status === 'wrong-current' || status === 'weak' || status === 'failed'
        ? PASSWORD_ERRORS[status]
        : null

  return (
    <Row
      label="Password"
      value={
        <>
          <span aria-hidden className="tracking-widest">
            ••••••••
          </span>
          {status === 'done' && !open && <SavedNote>Password changed</SavedNote>}
        </>
      }
      action={
        <RowButton aria-expanded={open} onClick={toggle}>
          {open ? 'Cancel' : 'Change'}
        </RowButton>
      }
    >
      {open && (
        <form onSubmit={handleSubmit} className="max-w-md space-y-3" noValidate>
          <PasswordInput id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
          <div className="space-y-1">
            <PasswordInput id="new-password" label="New password" value={next} onChange={setNext} autoComplete="new-password" describedBy="new-password-hint" />
            <p id="new-password-hint" className="text-sm text-muted-foreground">
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
          </div>
          <PasswordInput id="confirm-password" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />

          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={signOutOthers}
              onChange={(e) => setSignOutOthers(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-primary"
            />
            <span>
              <span className="font-semibold">Log out my other devices</span>
              <span className="block text-muted-foreground">You stay logged in here.</span>
            </span>
          </label>

          {errorText && (
            <p role="alert" className="text-sm text-destructive">
              {errorText}
            </p>
          )}

          <Button type="submit" className="h-11 rounded-xl px-5 font-heading font-bold" disabled={!online || status === 'saving'}>
            {status === 'saving' ? 'Changing…' : 'Change password'}
          </Button>
        </form>
      )}
    </Row>
  )
}

/* --------------------------------- Study plan --------------------------------- */

/** "2027-03-14" → "Mar 14, 2027" (read as a local date, so it never shifts a day). */
function formatDate(value: string) {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function ExamDateRow({ settings, open, onToggle }: { settings: StudySettings; open: boolean; onToggle: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const [now] = useState(() => new Date())
  const saved = settings.examDate ?? ''
  const [examDate, setExamDate] = useState(saved)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const dateOk = examDate === '' || isValidDate(examDate)

  function toggle() {
    setExamDate(saved)
    setStatus('idle')
    onToggle(!open)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!dateOk) return
    setStatus('saving')
    try {
      await saveStudySettings({ examDate: examDate || null, dailyTarget: settings.dailyTarget })
      await queryClient.invalidateQueries({ queryKey: ['study-settings'] })
      setStatus('saved')
      onToggle(false)
    } catch {
      setStatus('error')
    }
  }

  const preview = !dateOk
    ? 'That isn’t a real date.'
    : examDate
      ? (countdownLabel(daysUntil(examDate, now)) ?? 'This date has passed.')
      : 'Not set. Home won’t show a countdown.'

  return (
    <Row
      label="Board exam date"
      value={
        <>
          {saved ? (
            <>
              <Strong>{formatDate(saved)}</Strong>
              <span className="text-sm"> · {countdownLabel(daysUntil(saved, now)) ?? 'This date has passed'}</span>
            </>
          ) : (
            'Not set'
          )}
          {status === 'saved' && !open && <SavedNote />}
        </>
      }
      action={
        <RowButton aria-expanded={open} onClick={toggle}>
          {open ? 'Cancel' : 'Edit'}
        </RowButton>
      }
    >
      {open && (
        <form onSubmit={handleSubmit} className="max-w-md space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="exam-date" className="block text-sm font-semibold">
              Board exam date
            </label>
            <div className="flex gap-2">
              <input
                id="exam-date"
                type="date"
                value={examDate}
                min={`${now.getFullYear()}-01-01`}
                autoFocus
                onChange={(e) => setExamDate(e.target.value)}
                aria-invalid={!dateOk}
                aria-describedby="exam-date-preview"
                className={INPUT_CLASS}
              />
              {examDate && (
                <Button type="button" variant="outline" className="h-12 rounded-xl font-heading" onClick={() => setExamDate('')}>
                  Clear
                </Button>
              )}
            </div>
            <p id="exam-date-preview" className={cn('text-sm', dateOk ? 'text-muted-foreground' : 'text-destructive')} aria-live="polite">
              {preview}
            </p>
          </div>
          {status === 'error' && (
            <p role="alert" className="text-sm text-destructive">
              {SAVE_FAILED}
            </p>
          )}
          <Button type="submit" className="h-11 rounded-xl px-5 font-heading font-bold" disabled={!dateOk || examDate === saved || status === 'saving'}>
            {status === 'saving' ? 'Saving…' : 'Save'}
          </Button>
        </form>
      )}
    </Row>
  )
}

/** Daily goal: tap a number and it's saved (no Edit step; it's one tap either way). */
function DailyGoalRow({ settings }: { settings: StudySettings }) {
  const queryClient = useQueryClient()
  const [picked, setPicked] = useState<number | null>(null) // shown while saving, before the refetch
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const current = picked ?? settings.dailyTarget

  async function pick(n: number) {
    if (n === current) return
    setPicked(n)
    setStatus('saving')
    try {
      await saveStudySettings({ examDate: settings.examDate, dailyTarget: n })
      await queryClient.invalidateQueries({ queryKey: ['study-settings'] })
      setStatus('saved')
    } catch {
      setStatus('error')
    }
    setPicked(null) // back to the saved value (the new one, or the old one if it failed)
  }

  return (
    <Row
      label="Daily goal"
      hint="Questions a day"
      value={
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Daily goal, questions a day">
            {DAILY_TARGET_CHOICES.map((n) => (
              <label
                key={n}
                className={cn(
                  'flex h-11 min-w-14 cursor-pointer items-center justify-center rounded-xl border-2 border-ink px-3 font-heading font-bold text-foreground tabular-nums has-focus-visible:ring-3 has-focus-visible:ring-ring/40',
                  // the chosen one is pressed down (no shadow); the others stand up as stickers
                  current === n ? 'translate-y-[3px] bg-primary text-white' : 'bg-card shadow-toon-sm hover:bg-secondary/40',
                )}
              >
                <input type="radio" name="daily-target" checked={current === n} onChange={() => pick(n)} className="sr-only" />
                {n}
              </label>
            ))}
            {status === 'saved' && <SavedNote />}
          </div>
          {status === 'error' && (
            <p role="alert" className="text-sm text-destructive">
              {SAVE_FAILED}
            </p>
          )}
        </div>
      }
    />
  )
}

/* -------------------------------- This device -------------------------------- */

/** The two dots on each Design choice: its blue and its gold (fixed colors, so each one shows its own look). */
const THEME_CHOICES: { id: Theme; label: string; dots: [string, string]; outlined: boolean }[] = [
  { id: 'modern', label: 'Modern', dots: ['#0B7FA3', '#F7B538'], outlined: false },
  { id: 'cartoon', label: 'Cartoon', dots: ['#0B7FA3', '#F7B538'], outlined: true },
  { id: 'pastel', label: 'Pastel', dots: ['#5CC3F2', '#FFD452'], outlined: false },
]

/** Design: tap a look and the whole app changes right away (saved on this device, src/lib/theme.ts). */
function DesignRow() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  function pick(next: Theme) {
    applyTheme(next)
    setTheme(next)
  }

  return (
    <Row
      label="Design"
      hint="How the app looks"
      value={
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Design">
          {THEME_CHOICES.map((choice) => (
            <label
              key={choice.id}
              className={cn(
                'flex h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-ink px-3.5 font-heading font-bold has-focus-visible:ring-3 has-focus-visible:ring-ring/40',
                theme === choice.id ? 'translate-y-[3px] bg-primary text-white' : 'bg-card text-foreground shadow-toon-sm hover:bg-secondary/40',
              )}
            >
              <input type="radio" name="design" checked={theme === choice.id} onChange={() => pick(choice.id)} className="sr-only" />
              <span aria-hidden className="flex -space-x-1">
                {choice.dots.map((color) => (
                  <span
                    key={color}
                    className={cn('size-3.5 rounded-full', choice.outlined ? 'border-2 border-[#0E3445]' : 'ring-2 ring-white')}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </span>
              {choice.label}
            </label>
          ))}
        </div>
      }
    />
  )
}

/** Install app: what to do depends on the device (see lib/install.ts). The same help as the tip on top. */
function InstallRow() {
  const { mode, promptInstall } = useInstall()
  const [showSteps, setShowSteps] = useState(false)

  const value =
    mode === 'installed' ? (
      <span className="inline-flex items-center gap-1.5 font-semibold text-correct">
        <Check className="size-4" aria-hidden />
        Installed
      </span>
    ) : mode === 'manual' ? (
      <span className="text-sm">
        In your browser’s menu, choose <span className="font-semibold text-foreground">Install app</span> or{' '}
        <span className="font-semibold text-foreground">Add to Home Screen</span>.
      </span>
    ) : (
      <span className="text-sm">Opens like an app from your Home Screen.</span>
    )

  const action =
    mode === 'prompt' ? (
      <RowButton onClick={promptInstall}>Install</RowButton>
    ) : mode === 'ios' ? (
      <RowButton aria-expanded={showSteps} onClick={() => setShowSteps((s) => !s)}>
        {showSteps ? 'Hide' : 'Show me how'}
      </RowButton>
    ) : undefined

  return (
    <Row label="Install app" value={value} action={action}>
      {mode === 'ios' && showSteps && (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          <li>
            Tap <ShareKey /> in Safari’s toolbar. On iPhone, if you don’t see it, tap the More button (three dots) first.
          </li>
          <li>
            Choose <span className="font-semibold">Add to Home Screen</span>, then tap <span className="font-semibold">Add</span>.
          </li>
          <li>Open ProjectRMT from its new icon on your Home Screen.</li>
        </ol>
      )}
    </Row>
  )
}

/** "just now", "5 min ago", "3 h ago", or the date. */
function timeAgo(time: number, now: number) {
  const minutes = Math.round((now - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `on ${new Date(time).toLocaleDateString()}`
}

/** Offline practice: what's saved on this device, and answers still waiting to reach the server (lib/offline). */
function OfflineRow() {
  const bank = useBankStatus()
  const pending = usePendingAnswerCount()
  const online = useOnline()
  const [failed, setFailed] = useState(false)
  const [now] = useState(() => Date.now()) // when the page opened, for "updated 2 h ago"

  async function update() {
    setFailed(false)
    setFailed(!(await downloadBank()))
  }

  return (
    <Row
      label="Offline practice"
      hint="Practice, Mock exam and Flashcards work without internet."
      value={
        <div className="space-y-0.5 text-sm" aria-live="polite">
          <p>
            {bank.downloading ? (
              'Saving questions…'
            ) : bank.questionCount !== null && bank.savedAt !== null ? (
              <>
                <span className="font-heading text-lg font-bold text-foreground tabular-nums">{bank.questionCount.toLocaleString()}</span> questions
                saved · updated {timeAgo(bank.savedAt, now)}
              </>
            ) : (
              'Nothing saved yet. It saves by itself while you’re online.'
            )}
          </p>
          {pending > 0 ? (
            <p className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <CloudUpload className="size-4 text-primary" aria-hidden />
              {pending} {pending === 1 ? 'answer' : 'answers'} waiting to sync
            </p>
          ) : (
            <p className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-correct" aria-hidden />
              All answers synced
            </p>
          )}
          {failed && <p className="text-destructive">Couldn’t update. Check your internet connection and try again.</p>}
        </div>
      }
      action={
        <RowButton disabled={!online || bank.downloading} onClick={update}>
          {online ? 'Update now' : 'Offline'}
        </RowButton>
      }
    />
  )
}

/* -------------------------------- Danger zone -------------------------------- */

const CONFIRM_WORD = 'RESET'

/** Wipes her progress after she types RESET. Kept apart from the groups, with a red border, so it can't be hit by accident. */
function ResetProgress() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [status, setStatus] = useState<'idle' | 'resetting' | 'done' | 'error'>('idle')

  function close() {
    setOpen(false)
    setTyped('')
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault()
    if (typed.trim() !== CONFIRM_WORD) return
    setStatus('resetting')
    try {
      await resetProgress()
      // Answers waiting on this device would bring old progress back, and the offline copy still has it.
      clearOutbox()
      void downloadBank()
      // Every page's stats come from these tables, so refetch everything except her settings.
      await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'study-settings' })
      setStatus('done')
      close()
    } catch {
      setStatus('error')
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border-[2.5px] border-ink bg-wrong-soft/60 px-5 py-4 shadow-toon" aria-labelledby="reset-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 id="reset-title" className="font-semibold text-destructive">
            Reset progress
          </h2>
          <p className="text-sm text-muted-foreground">
            Deletes quiz and mock exam history, scores, streak, flashcard schedule and today’s plan (a new one starts from zero). Keeps your own
            questions, books, uploads, exam date and daily goal. Can’t be undone.
          </p>
        </div>
        {!open && (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl px-4 font-heading font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              setOpen(true)
              setStatus('idle')
            }}
          >
            Reset…
          </Button>
        )}
      </div>

      {open && (
        <form onSubmit={handleReset} className="space-y-3 rounded-2xl border-2 border-dashed border-destructive/50 bg-card p-4">
          <label htmlFor="reset-confirm" className="block text-sm font-semibold">
            Type {CONFIRM_WORD} to confirm
          </label>
          <input
            id="reset-confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoFocus
            className={cn(INPUT_CLASS, 'max-w-xs')}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-11 rounded-xl font-heading px-4" onClick={close} disabled={status === 'resetting'}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-11 rounded-xl bg-destructive px-4 font-heading font-semibold text-white hover:bg-destructive/85"
              disabled={typed.trim() !== CONFIRM_WORD || status === 'resetting'}
            >
              {status === 'resetting' ? 'Deleting…' : 'Delete all progress'}
            </Button>
          </div>
        </form>
      )}

      {(status === 'done' || status === 'error') && (
        <p role="status" className="text-sm">
          {status === 'done' ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-correct">
              <Check className="size-4" aria-hidden />
              Progress reset. You’re starting fresh.
            </span>
          ) : (
            <span className="text-destructive">Couldn’t reset. Check your internet connection and try again.</span>
          )}
        </p>
      )}
    </section>
  )
}

/* ---------------------------------- Access requests (admin only) ---------------------------------- */

/**
 * One person: round badge, then their EMAIL first (the name is typed by the person themself, so a stranger
 * could copy a real classmate's name), then that name, how they sign in, and the note. Then the buttons.
 */
function MemberRow({ member, note, children }: { member: Member; note?: string; children?: ReactNode }) {
  const details = [member.name && `Name: ${member.name}`, signInMethod(member.providers), note].filter(Boolean).join(' · ')
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 px-5 py-3 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto]">
      <span aria-hidden className="grid size-11 place-items-center rounded-full border-2 border-ink bg-[#D5F1F6] font-heading font-bold text-primary-deep">
        {initials(null, member.email)}
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold">{member.email}</p>
        <p className="truncate text-sm text-muted-foreground">{details}</p>
      </div>
      {children && <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1">{children}</div>}
    </div>
  )
}

/**
 * An admin account, kept apart from the members (common region: same box = same kind of thing).
 * Always on top and always shown, with a light blue tint, a dark badge and an ADMIN pill. No buttons: an admin can't be removed here.
 */
function AdminRow({ member, isYou }: { member: Member; isYou: boolean }) {
  const details = [member.name && `Name: ${member.name}`, signInMethod(member.providers)].filter(Boolean).join(' · ')
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-3.5 bg-primary/5 px-5 py-3.5">
      <span aria-hidden className="grid size-11 place-items-center rounded-full border-2 border-ink bg-highlight font-heading font-bold text-foreground">
        {initials(null, member.email)}
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {member.email}
          {isYou && <span className="font-normal text-muted-foreground"> (you)</span>}
        </p>
        <p className="truncate text-sm text-muted-foreground">{details}</p>
      </div>
      <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-primary-deep px-2.5 py-0.5 text-xs font-bold tracking-wide text-white">
        <ShieldCheck className="size-3.5" aria-hidden />
        ADMIN
      </span>
    </div>
  )
}

/**
 * Notifications on this device, even with the app closed: new features the admin sends (migration 0050), and for
 * the admin also new access requests (0040). Each device is turned on by itself. On iPhone and iPad it only works
 * from the Home Screen icon.
 */
function PushRow() {
  const isAdmin = useAuth().access?.isAdmin ?? false
  const online = useOnline()
  const { mode } = useInstall()
  const support = pickPushSupport({
    hasPush: canUsePush(),
    ios: isIosDevice(navigator.userAgent, navigator.maxTouchPoints),
    standalone: mode === 'installed',
  })
  const state = useQuery({ queryKey: ['push-state'], queryFn: loadPushState, enabled: support === 'ready' })
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  async function run(action: () => Promise<unknown>, okText: string | null, failText: string) {
    setBusy(true)
    setNote(null)
    try {
      await action()
      if (okText) setNote({ ok: true, text: okText })
    } catch {
      setNote({ ok: false, text: failText })
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['push-state'] })
      setBusy(false)
    }
  }

  const turnOn = () => void run(turnOnPush, null, 'Couldn’t turn on notifications. Check your internet connection and try again.')
  const turnOff = () => void run(turnOffPush, null, 'Couldn’t turn off notifications. Check your internet connection and try again.')
  const test = () => void run(sendTestPush, 'Sent. It should pop up in a few seconds.', 'Couldn’t send the test. Try again.')

  let value: ReactNode
  let action: ReactNode
  if (support === 'needs-install') {
    value = <span className="text-sm">On iPhone and iPad, add ProjectRMT to your Home Screen first, then open it from there.</span>
  } else if (support === 'unsupported') {
    value = <span className="text-sm">This browser can’t show notifications.</span>
  } else if (state.isPending) {
    value = 'Checking…'
  } else if (state.isError) {
    value = <span className="text-sm">Couldn’t check. Check your internet connection, then refresh.</span>
  } else if (state.data === 'blocked') {
    value = (
      <span className="text-sm">
        Blocked on this device. To allow them, open your phone’s <span className="font-semibold text-foreground">Settings</span>, then{' '}
        <span className="font-semibold text-foreground">Notifications</span>, then <span className="font-semibold text-foreground">ProjectRMT</span>.
      </span>
    )
  } else if (state.data === 'on') {
    value = (
      <span className="inline-flex items-center gap-1.5 font-semibold text-correct">
        <Check className="size-4" aria-hidden />
        On for this device
      </span>
    )
    action = (
      <RowButton disabled={busy || !online} onClick={turnOff}>
        Turn off
      </RowButton>
    )
  } else {
    value = <span className="text-sm">{isAdmin ? 'Get a notification on this device when something new comes out or someone asks to join.' : 'Get a notification on this device when something new comes out. A few times a month at most.'}</span>
    action = (
      <RowButton disabled={busy || !online} onClick={turnOn}>
        {busy ? 'Turning on…' : 'Turn on'}
      </RowButton>
    )
  }

  return (
    <Row label="Notifications" hint={isAdmin ? 'New features, access requests' : 'New features'} value={value} action={action}>
      {((isAdmin && state.data === 'on') || note) && (
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && state.data === 'on' && (
            <Button type="button" variant="outline" className="h-11 rounded-xl font-heading gap-1.5 px-4 font-bold" disabled={busy || !online} onClick={test}>
              <BellRing className="size-4" aria-hidden />
              Send test
            </Button>
          )}
          {note && (
            <p role={note.ok ? 'status' : 'alert'} className={cn('text-sm', note.ok ? 'font-semibold text-correct' : 'text-destructive')}>
              {note.text}
            </p>
          )}
        </div>
      )}
    </Row>
  )
}

/**
 * The admin's list (migrations 0033–0035), three parts:
 * - people waiting, with Accept / Decline (always shown)
 * - Members: who can use the app, with Remove (folded until View)
 * - Declined: removed or turned-down accounts, with Accept (let back in) and Delete (gone for good) (folded until View)
 * Keeping Declined apart stops the Members list from filling up with people who aren't members.
 */
function AccessGroup() {
  const queryClient = useQueryClient()
  const online = useOnline()
  const members = useQuery({ queryKey: ['members'], queryFn: listMembers, refetchInterval: 60_000 })
  const [showMembers, setShowMembers] = useState(false)
  const [showDeclined, setShowDeclined] = useState(false)
  const [busy, setBusy] = useState<string | null>(null) // the account being saved right now
  const [failed, setFailed] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Member | null>(null) // the account in the "Delete for good?" box
  const [deleted, setDeleted] = useState<string | null>(null) // email of the account just deleted
  const [resetting, setResetting] = useState<Member | null>(null) // the account in the "Reset this password?" box
  // The temporary password just made, shown once. Only kept in memory, and gone when the box closes.
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const id = useId()
  const dialogHeadingId = useId()
  const resetHeadingId = useId()
  const tempHeadingId = useId()
  const [now] = useState(() => Date.now())
  const myId = useAuth().session?.user.id

  /** Runs one change, then reloads the list. */
  async function run(member: Member, action: () => Promise<void>, failText: string) {
    setBusy(member.userId)
    setFailed(null)
    setDeleted(null)
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: ['members'] })
      return true
    } catch {
      setFailed(failText)
      return false
    } finally {
      setBusy(null)
    }
  }

  const decide = (member: Member, status: 'approved' | 'declined') =>
    void run(member, () => setMemberAccess(member.userId, status), SAVE_FAILED)

  async function confirmReset() {
    if (!resetting) return
    const member = resetting
    setResetting(null)
    const password = makeTempPassword()
    const ok = await run(
      member,
      () => adminResetPassword(member.userId, password),
      'Couldn’t reset the password. Check your internet connection and try again.',
    )
    if (ok) {
      setCopied(false)
      setTemp({ email: member.email, password })
    }
  }

  async function copyTemp() {
    if (!temp) return
    try {
      await navigator.clipboard.writeText(temp.password)
      setCopied(true)
    } catch {
      // Clipboard blocked: the password is on screen to copy by hand.
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    const member = deleting
    setDeleting(null)
    const ok = await run(member, () => deleteMember(member.userId), 'Couldn’t delete the account. Check your internet connection and try again.')
    if (ok) setDeleted(member.email)
  }

  const all = members.data ?? []
  const pending = all.filter((member) => member.status === 'pending' && !member.isAdmin)
  // Admins get their own rows on top; Members lists (and counts) only the people the admin manages.
  const admins = all.filter((member) => member.isAdmin)
  const approved = all.filter((member) => member.status === 'approved' && !member.isAdmin)
  const declined = all.filter((member) => member.status === 'declined' && !member.isAdmin)
  const asked = (member: Member) => `asked ${timeAgo(new Date(member.requestedAt).getTime(), now)}`
  const locked = (member: Member) => busy !== null || !online || member.isAdmin
  const dangerButton = 'text-wrong hover:bg-wrong/5'

  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 flex items-center gap-2 px-1 text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
        Access requests
        {pending.length > 0 && (
          <span className="rounded-full border-2 border-ink bg-highlight px-2 py-px tracking-normal text-[#3B2A06]">{pending.length}</span>
        )}
      </h2>
      <div className="divide-y-2 divide-dashed divide-border overflow-hidden rounded-3xl border-[2.5px] border-ink bg-card shadow-toon">
        {members.isPending && <p className="px-5 py-4 text-muted-foreground">Loading…</p>}
        {members.isError && (
          <p role="alert" className="px-5 py-4 text-sm text-destructive">
            Couldn’t load the list. Check your internet connection, then refresh.
          </p>
        )}
        {admins.map((member) => (
          <AdminRow key={member.userId} member={member} isYou={member.userId === myId} />
        ))}
        {members.isSuccess && pending.length === 0 && <p className="px-5 py-4 text-muted-foreground">No one is waiting.</p>}

        {pending.map((member) => (
          <MemberRow key={member.userId} member={member} note={asked(member)}>
            <RowButton className={dangerButton} disabled={locked(member)} onClick={() => decide(member, 'declined')}>
              Decline
            </RowButton>
            <Button
              type="button"
              className="h-11 rounded-xl px-5 font-heading text-base font-bold"
              disabled={locked(member)}
              onClick={() => decide(member, 'approved')}
            >
              {busy === member.userId ? 'Saving…' : 'Accept'}
            </Button>
          </MemberRow>
        ))}

        {failed && (
          <p role="alert" className="px-5 py-3 text-sm text-destructive">
            {failed}
          </p>
        )}
        {deleted && (
          <p role="status" className="flex items-center gap-1.5 px-5 py-3 text-sm font-semibold text-correct">
            <Check className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-all">Deleted {deleted}.</span>
          </p>
        )}

        {members.isSuccess && (
          <Row
            label="Members"
            hint="People who can use the app"
            value={<Strong>{approved.length}</Strong>}
            action={
              <RowButton aria-expanded={showMembers} onClick={() => setShowMembers((shown) => !shown)}>
                {showMembers ? 'Hide' : 'View'}
              </RowButton>
            }
          />
        )}
        {showMembers &&
          approved.map((member) => (
            <MemberRow key={member.userId} member={member} note={lastStudiedLabel(member.lastActiveAt, now) ?? undefined}>
              {/* Only accounts that log in with email have a password here (Google accounts don't). */}
              {member.providers.includes('email') && (
                <RowButton disabled={locked(member)} onClick={() => setResetting(member)}>
                  {busy === member.userId ? 'Saving…' : 'Reset password'}
                </RowButton>
              )}
              <RowButton className={dangerButton} disabled={locked(member)} onClick={() => decide(member, 'declined')}>
                Remove
              </RowButton>
            </MemberRow>
          ))}

        {/* Only shown when there is someone in it. */}
        {members.isSuccess && declined.length > 0 && (
          <Row
            label="Declined"
            hint="Can’t use the app"
            value={<Strong>{declined.length}</Strong>}
            action={
              <RowButton aria-expanded={showDeclined} onClick={() => setShowDeclined((shown) => !shown)}>
                {showDeclined ? 'Hide' : 'View'}
              </RowButton>
            }
          />
        )}
        {showDeclined &&
          declined.map((member) => (
            <MemberRow key={member.userId} member={member} note={asked(member)}>
              <RowButton className={dangerButton} disabled={locked(member)} onClick={() => setDeleting(member)}>
                Delete
              </RowButton>
              <RowButton disabled={locked(member)} onClick={() => decide(member, 'approved')}>
                {busy === member.userId ? 'Saving…' : 'Accept'}
              </RowButton>
            </MemberRow>
          ))}
      </div>

      {/* Reset password: asks first (Cancel gets the focus), then shows the temporary password once. */}
      <Dialog open={resetting !== null} onClose={() => setResetting(null)} labelledBy={resetHeadingId}>
        <div className="space-y-4 p-5">
          <h3 id={resetHeadingId} className="text-xl font-bold">
            Reset this password?
          </h3>
          <p className="font-semibold break-all">{resetting?.email}</p>
          <p className="text-sm text-muted-foreground">
            You’ll get a temporary password to send them. Their old password stops working, and they’re logged out on every
            device. After they log in, they have to choose a new password.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus className="h-11 rounded-xl font-heading px-4 font-bold" onClick={() => setResetting(null)}>
              Cancel
            </Button>
            <Button type="button" className="h-11 rounded-xl font-heading px-4 font-bold" onClick={() => void confirmReset()}>
              Reset password
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={temp !== null} onClose={() => setTemp(null)} labelledBy={tempHeadingId} closeOnBackdrop={false}>
        <div className="space-y-4 p-5">
          <h3 id={tempHeadingId} className="text-xl font-bold">
            Temporary password
          </h3>
          <p className="text-sm text-muted-foreground">
            For <b className="break-all text-foreground">{temp?.email}</b>. Send it to them in a private message.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-ink bg-[#D5F1F6]/50 px-4 py-3.5">
            <span className="font-mono text-2xl font-bold tracking-wider select-all">{temp?.password}</span>
            <Button type="button" className="h-10 rounded-xl font-heading gap-1.5 px-3.5 font-bold" onClick={() => void copyTemp()}>
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="flex items-start gap-2 rounded-xl border-2 border-ink bg-highlight-soft px-3 py-2.5 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-[#9A5B00]" aria-hidden />
            This is the only time you’ll see it. If you lose it, reset again.
          </p>
          <div className="flex justify-end">
            <Button type="button" className="h-11 rounded-xl font-heading px-5 font-bold" onClick={() => setTemp(null)}>
              Done
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Delete can't be undone, so it always asks first. Cancel is the safe default (it gets the focus). */}
      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} labelledBy={dialogHeadingId}>
        <div className="space-y-4 p-5">
          <h3 id={dialogHeadingId} className="text-xl font-bold">
            Delete this account?
          </h3>
          <p className="font-semibold break-all">{deleting?.email}</p>
          <p className="text-sm text-muted-foreground">
            Their account and everything in it are deleted for good: progress, questions, books and game history. This
            can’t be undone. If they sign in again, it shows up here as a new request.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus className="h-11 rounded-xl font-heading px-4 font-bold" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button type="button" className="h-11 rounded-xl font-heading bg-wrong px-4 font-bold text-white hover:bg-wrong/90" onClick={() => void confirmDelete()}>
              Delete account
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  )
}

export default function SettingsPage() {
  const settings = useStudySettings()
  const { session, access } = useAuth()
  const email = session?.user.email
  // Someone who only ever signed in with Google has no password here to change.
  const hasPassword = session?.user.app_metadata.providers?.includes('email') ?? true
  const [editing, setEditing] = useState<Editing>(null)

  if (settings.isPending) return <FullPageMessage>Loading…</FullPageMessage>
  if (settings.isError) return <FullPageMessage>Couldn’t load your settings. Check your internet connection, then refresh.</FullPageMessage>

  /** Opening one row's form closes any other. */
  const toggle = (row: Exclude<Editing, null>) => (open: boolean) => setEditing(open ? row : null)

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="Settings" subtitle="You and your study plan." />

      {access?.isAdmin && <AccessGroup />}

      <Group title="Account">
        <NameRow open={editing === 'name'} onToggle={toggle('name')} />
        <Row label="Email" value={<span className="break-all">{email}</span>} />
        {hasPassword ? (
          <PasswordRow open={editing === 'password'} onToggle={toggle('password')} />
        ) : (
          <Row label="Password" value="You sign in with Google, so there’s no password to change." />
        )}
      </Group>

      <Group title="Study plan">
        <ExamDateRow settings={settings.data} open={editing === 'exam'} onToggle={toggle('exam')} />
        <DailyGoalRow settings={settings.data} />
      </Group>

      <Group title="This device">
        <DesignRow />
        <InstallRow />
        <PushRow />
        <OfflineRow />
        {/* Which push is on this device: if someone says they see an old screen, compare this with the latest push. */}
        <Row label="App version" value={__APP_VERSION__} />
      </Group>

      <WhatsNewGroup />

      <ResetProgress />
    </div>
  )
}

/** Every What's new, newest first: "See it" opens the same sheet as on Home, for anyone who closed it too fast. */
function WhatsNewGroup() {
  const navigate = useNavigate()
  const isAdmin = useAuth().access?.isAdmin ?? false
  const [open, setOpen] = useState<WhatsNew | null>(null)
  const [sending, setSending] = useState<WhatsNew | null>(null)
  const status = useQuery({ queryKey: ['news-push-status'], queryFn: loadNewsPushStatus, enabled: isAdmin })
  return (
    <>
      <Group title="What’s new">
        {WHATS_NEW.map((n) => (
          <Row
            key={n.id}
            label={n.title.split(':')[0]}
            value={
              <>
                {n.line}{' '}
                <span className="text-muted-foreground">· {new Date(`${n.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              </>
            }
            action={<RowButton onClick={() => setOpen(n)}>See it</RowButton>}
          >
            {/* The owner sends it to every member's device, once (migration 0050). */}
            {isAdmin && status.isSuccess && <NewsPushLine news={n} sent={status.data.sent.get(n.id)} onSend={() => setSending(n)} />}
          </Row>
        ))}
      </Group>
      {isAdmin && <SendNewsDialog key={sending?.id ?? 'none'} news={sending} devices={status.data?.devices ?? 0} onClose={() => setSending(null)} />}
      <WhatsNewSheet
        news={open ? [open] : []}
        onLater={() => setOpen(null)}
        onTry={(n) => {
          setOpen(null)
          navigate(n.to)
        }}
      />
    </>
  )
}

/** Under a What's new row, for the admin: "Sent to 9 devices · Dec 3", or Send notification. */
function NewsPushLine({ news, sent, onSend }: { news: WhatsNew; sent: { at: string; devices: number } | undefined; onSend: () => void }) {
  if (sent) {
    return (
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-correct">
        <Check className="size-4" aria-hidden />
        Notification sent to {sent.devices} {sent.devices === 1 ? 'device' : 'devices'} · {new Date(sent.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
      </p>
    )
  }
  return (
    <Button type="button" variant="outline" className="h-11 gap-1.5 rounded-xl px-4 font-heading font-bold" onClick={onSend} aria-label={`Send a notification about ${news.title}`}>
      <BellRing className="size-4" aria-hidden />
      Send notification
    </Button>
  )
}

/** The admin's confirm: what members will see, how many devices, one Send. Each entry goes out once. */
function SendNewsDialog({ news, devices, onClose }: { news: WhatsNew | null; devices: number; onClose: () => void }) {
  const queryClient = useQueryClient()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [previewed, setPreviewed] = useState(false)
  const message = news ? newsPushMessage(news) : null

  /** "Send to my devices first": the same notification, only to her own devices; as often as she likes. */
  async function preview() {
    if (!news) return
    setBusy(true)
    setFailed(null)
    try {
      await sendNewsPreview(newsPushMessage(news))
      setPreviewed(true)
    } catch (err) {
      setFailed(err instanceof Error && err.message.includes('No device') ? 'Turn on Notifications on one of your devices first (This device, above).' : 'Couldn’t send it. Check your internet connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function send() {
    if (!news) return
    setBusy(true)
    setFailed(null)
    try {
      await sendNewsPush(newsPushMessage(news))
      onClose()
    } catch (err) {
      setFailed(err instanceof Error && err.message.includes('Already sent') ? 'This one was already sent.' : 'Couldn’t send it. Check your internet connection and try again.')
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['news-push-status'] })
      setBusy(false)
    }
  }

  return (
    <Dialog open={news !== null} onClose={onClose} labelledBy="send-news-heading" variant="bottom">
      {message && (
        <div className="space-y-4">
          <div>
            <h2 id="send-news-heading" className="text-xl font-bold">
              Send to members
            </h2>
            <p className="text-muted-foreground">
              {devices === 0 ? 'No device has notifications on yet.' : `${devices} ${devices === 1 ? 'device has' : 'devices have'} notifications on.`} Each What’s new goes out once.
            </p>
          </div>
          {/* What it looks like on their lock screen */}
          <div className="rounded-2xl border-2 border-ink/60 bg-secondary/40 p-3.5">
            <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">ProjectRMT · now</p>
            <p className="font-bold">{message.title}</p>
            <p className="text-sm">{message.body}</p>
          </div>
          {/* Try it on her own devices first: repeatable, members get nothing. */}
          <div className="space-y-1.5">
            <Button type="button" variant="outline" className="h-12 w-full gap-1.5 rounded-xl font-heading font-bold" disabled={busy || !online} onClick={() => void preview()}>
              <BellRing className="size-4" aria-hidden />
              Send to my devices first
            </Button>
            <p role="status" className={cn('text-sm', previewed ? 'font-semibold text-correct' : 'text-muted-foreground')}>
              {previewed ? 'Sent to your devices. Check that it looks right, then send it to everyone.' : 'Only you get it. You can do this as many times as you like.'}
            </p>
          </div>
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {failed}
            </p>
          )}
          <div className="grid gap-2.5 sm:grid-cols-[1fr_1.7fr]">
            <Button type="button" variant="outline" className="h-12 rounded-xl font-heading font-bold max-sm:order-2" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" className="h-12 rounded-xl font-heading font-bold" disabled={busy || !online || devices === 0} onClick={() => void send()}>
              {busy ? 'Sending…' : `Send to ${devices} ${devices === 1 ? 'device' : 'devices'}`}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
