import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { supabase } from '@/lib/supabase'
import { AuthShell, PhoneStrip, ReportSlip, Stamp } from './AuthShell'
import { useAuth } from './authContext'

// Shown instead of the app while a logged-in account is not an approved member (migration 0033):
// "pending" right after the first Google sign-in, or "declined" if the admin said no.
// Same card as the login page, so signing in and waiting feel like one flow.

/** How often the page asks "am I accepted yet?" by itself. */
const CHECK_EVERY_MS = 15_000

/** Where new users message the admin with their sign-in email to get accepted. */
const ADMIN_TIKTOK_HANDLE = '@clarkcode.ai'
const ADMIN_TIKTOK_URL = 'https://www.tiktok.com/@clarkcode.ai'

/** "Today, 2:14 PM" or "Nov 11, 2:14 PM". */
function formatRequested(iso: string | null) {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const isToday = date.toDateString() === new Date().toDateString()
  return isToday ? `Today, ${time}` : `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`
}

/** The sign-in email with a "Copy" chip, so it can be pasted straight into the TikTok message. */
function EmailToCopy({ email }: { email: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
    } catch {
      // Clipboard blocked: the email is still on screen to type by hand.
    }
  }

  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-card py-1 pr-1 pl-2.5">
      <span className="min-w-0 truncate font-bold" title={email}>
        {email}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? 'Email copied' : 'Copy email'}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border-2 border-ink bg-card px-2.5 text-[13px] font-bold shadow-[0_2px_0_var(--ink)] active:translate-y-0.5 active:shadow-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {copied ? <Check className="size-3.5 text-correct" /> : <Copy className="size-3.5" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-[15px] leading-snug">
      <span
        aria-hidden
        className="grid size-[26px] shrink-0 place-items-center rounded-full border-2 border-ink bg-highlight font-heading text-sm font-bold"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  )
}

const handle = <span className="font-bold text-primary">{ADMIN_TIKTOK_HANDLE}</span>

export default function AccessPendingPage() {
  const { session, access, recheckAccess } = useAuth()
  const [checking, setChecking] = useState(false)
  const [checkedOnce, setCheckedOnce] = useState(false)
  const declined = access?.status === 'declined'

  // While waiting: ask again every few seconds, and right away when she comes back to this tab.
  // The moment the admin accepts, RequireAuth swaps this page for the app.
  useEffect(() => {
    if (declined) return
    const ask = () => {
      if (document.visibilityState === 'visible') void recheckAccess()
    }
    const timer = window.setInterval(ask, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', ask)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [declined, recheckAccess])

  async function handleCheck() {
    setChecking(true)
    await recheckAccess()
    setChecking(false)
    setCheckedOnce(true)
  }

  const stamp = (size: string) => (
    <Stamp tone={declined ? 'declined' : 'pending'} className={size}>
      {declined ? 'DECLINED' : 'PENDING'}
    </Stamp>
  )
  const requested = formatRequested(access?.requestedAt ?? null)
  const email = session?.user.email ?? ''

  return (
    <AuthShell
      slip={
        <ReportSlip
          title="Access request"
          rows={[
            { label: 'Specimen', value: 'Received' },
            { label: 'Reviewed by', value: 'Admin' },
          ]}
          footLabel="Result"
          stamp={stamp('text-xl')}
        />
      }
      strip={
        <PhoneStrip>
          <span className="text-sm">Access request</span>
          {stamp('text-sm')}
        </PhoneStrip>
      }
    >
      {/* min-w-0: lets the one-line email shrink (with "…") instead of pushing the card wider than a phone. */}
      <div className="min-w-0 space-y-4 p-6 md:p-9">
        <div className="space-y-1">
          <h2 className="text-3xl font-bold">{declined ? 'Request declined' : 'Request sent'}</h2>
          <p className="text-muted-foreground">
            {declined ? (
              <>If you think this is a mistake, message {handle} on TikTok with the email you signed in with:</>
            ) : (
              'One more step: message the admin so they know it’s you.'
            )}
          </p>
          {declined && email && <EmailToCopy email={email} />}
        </div>

        {/* One status line instead of a details box: the title and the stamp already say most of it. */}
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <span
            aria-hidden
            className={cn(
              'size-2.5 shrink-0 rounded-full border-[1.5px] border-ink',
              declined ? 'bg-wrong' : 'bg-highlight',
            )}
          />
          <span>
            <b className={declined ? 'text-wrong' : 'text-[#8A5A10]'}>{declined ? 'Declined' : 'Waiting for admin'}</b>
            {checkedOnce && !checking
              ? ` · ${declined ? 'still declined' : 'not accepted yet'}`
              : !declined && requested && ` · requested ${requested.charAt(0).toLowerCase()}${requested.slice(1)}`}
          </span>
        </p>

        {!declined && (
          <div className="rounded-2xl border-2 border-ink bg-highlight-soft px-4 py-3.5">
            <h3 className="mb-2.5 font-heading text-[17px] font-bold">How to get accepted</h3>
            <ol className="space-y-2.5">
              <Step n={1}>Follow {handle} on TikTok.</Step>
              <Step n={2}>
                Message this email, the one you signed in with:
                {email && <EmailToCopy email={email} />}
              </Step>
              <Step n={3}>Come back here. The app opens by itself once you’re accepted.</Step>
            </ol>
          </div>
        )}

        {/* Side by side to save height on iPad and laptops; the main action sits on the right. */}
        <div className="flex gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleCheck}
            disabled={checking}
            className="h-12 flex-1 rounded-xl font-heading text-lg font-bold"
          >
            {checking ? 'Checking…' : 'Check again'}
          </Button>
          <a
            href={ADMIN_TIKTOK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants(), 'h-12 flex-1 gap-2 rounded-xl font-heading text-lg font-bold')}
          >
            {declined ? 'Message' : 'Open TikTok'}
            <ExternalLink className="size-[18px]" />
          </a>
        </div>

        <div className="-mt-1 text-center">
          <button
            type="button"
            onClick={() => void supabase.auth.signOut()}
            className="h-11 rounded-md px-3 font-bold text-primary hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Use a different account
          </button>
        </div>
      </div>
    </AuthShell>
  )
}
