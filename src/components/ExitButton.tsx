import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The Exit button at the top of a running quiz, mock exam or flashcard session.
 * It has its own fill and border so it clearly reads as a button (not a label), but stays neutral
 * (no blue or gold) so it never competes with the choices or Next.
 * tone "dark" = on the mock exam's dark run bar.
 */
export function ExitButton({ onClick, tone = 'light', className, compact = false }: { onClick: () => void; tone?: 'light' | 'dark'; className?: string; /** phones: just the X (screen readers still hear "Exit") */ compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 font-heading text-sm font-semibold outline-none',
        tone === 'light'
          ? 'border-2 border-ink bg-card text-foreground shadow-toon-sm transition-[transform,box-shadow,background-color] duration-75 active:translate-y-[3px] active:shadow-none hover:text-wrong focus-visible:ring-3 focus-visible:ring-ring/40'
          : 'border border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-white/60',
        className,
      )}
    >
      <X className="size-4" strokeWidth={2.6} aria-hidden />
      <span className={cn(compact && 'max-sm:sr-only')}>Exit</span>
    </button>
  )
}
