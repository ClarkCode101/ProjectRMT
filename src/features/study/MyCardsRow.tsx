import { BookOpen } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useStudyCards } from './api'

/**
 * On the Flashcards page: the cards she made from her PDFs in the Study Room, with how many are due and a
 * way to review them. Nothing when she has made none.
 */
export function MyCardsRow() {
  const cards = useStudyCards()
  const [openedAt] = useState(() => Date.now())
  if (cards.length === 0) return null
  const due = cards.filter((c) => new Date(c.review.due).getTime() <= openedAt).length
  return (
    <div className="flex shrink-0 items-center justify-center gap-3 text-sm">
      <BookOpen className="size-4 shrink-0 text-primary" aria-hidden />
      <span className="text-muted-foreground">
        My cards from the Study Room · <span className="font-bold text-foreground tabular-nums">{due > 0 ? `${due} due` : 'none due'}</span>
      </span>
      {due > 0 && (
        <Link to="/study/cards" className="rounded-lg border-2 border-ink bg-card px-3 py-1 font-heading font-bold outline-none hover:bg-secondary/50 focus-visible:ring-3 focus-visible:ring-ring/40">
          Review
        </Link>
      )}
    </div>
  )
}
