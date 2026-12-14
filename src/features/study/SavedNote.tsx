import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { durationLabel } from '@/lib/studyRoom/progress'

/** What the reader hands the Study Room when she leaves without finishing a chapter (router state). */
export type ReadingSaved = { pages: number; seconds: number }

const SHOW_MS = 4000

function readSaved(state: unknown): ReadingSaved | null {
  const saved = (state as { readingSaved?: ReadingSaved } | null)?.readingSaved
  return saved && typeof saved.pages === 'number' && typeof saved.seconds === 'number' ? saved : null
}

/**
 * Back from the reader: a small note at the top, "Saved · 1 page · 2 min", that goes away by itself.
 * It sits at the top so it never covers Continue (bottom, in the thumb zone). The router state is cleared
 * right away, so a refresh or coming Back to the page doesn't show it again.
 */
export function SavedNote() {
  const location = useLocation()
  const navigate = useNavigate()
  const [saved, setSaved] = useState(() => readSaved(location.state))

  useEffect(() => {
    if (!readSaved(location.state)) return
    void navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state, location.pathname, location.search, navigate])

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(null), SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [saved])

  if (!saved) return null
  const parts = ['Saved', saved.pages > 0 && `${saved.pages} ${saved.pages === 1 ? 'page' : 'pages'}`, saved.seconds >= 30 && durationLabel(saved.seconds)].filter(Boolean)
  return (
    <div role="status" className="saved-note pointer-events-none fixed inset-x-0 top-[calc(1rem+env(safe-area-inset-top))] z-30 flex justify-center px-4">
      <p className="flex items-center gap-2 rounded-full border-2 border-ink bg-card px-4 py-2 font-heading text-sm font-bold shadow-toon-sm">
        <Check className="size-4 text-correct" aria-hidden />
        {parts.join(' · ')}
      </p>
    </div>
  )
}
