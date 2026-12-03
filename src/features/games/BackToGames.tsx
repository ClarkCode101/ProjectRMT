import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'

/** "‹ Games" above a game's start screen: back to the page where she picks a game (or "‹ Review" above Practice, Mock exam, Flashcards). */
export function BackToGames({ to = '/games', label = 'Games' }: { to?: string; label?: string }) {
  return (
    <Link
      to={to}
      className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-md px-1 py-0.5 text-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {label}
    </Link>
  )
}
