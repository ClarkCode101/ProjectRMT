import { cn } from '@/lib/utils'

/** Touch screens press and hold; a mouse drags. Read once: a device doesn't change while reading. */
const touchScreen = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/** The three steps to make a card from the page, in the words of her device (the coach card and the empty Cards list). */
export function CardHowTo({ className }: { className?: string }) {
  const tap = touchScreen ? 'Tap' : 'Click'
  const steps = [
    touchScreen ? 'Press and hold a sentence on the page' : 'Drag over a sentence on the page',
    `${tap} Make a card at the bottom`,
    `${tap} the words to hide, then Save`,
  ]
  return (
    <ol className={cn('grid gap-2 sm:grid-cols-3', className)}>
      {steps.map((text, i) => (
        <li key={text} className="flex items-center gap-2.5 rounded-xl bg-secondary/50 px-3 py-2.5 text-sm font-semibold sm:flex-col sm:text-center">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
          {text}
        </li>
      ))}
    </ol>
  )
}
