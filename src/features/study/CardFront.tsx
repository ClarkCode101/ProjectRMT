import { frontPieces } from '@/lib/studyRoom/cards'
import { cn } from '@/lib/utils'

/** A card's front, with each hidden run drawn as a gold blank line (read aloud as "blank"). */
export function CardFront({ front, className }: { front: string; className?: string }) {
  return (
    <p className={cn('leading-snug', className)}>
      {frontPieces(front).map((piece, i) =>
        piece.blank ? (
          <span key={i} className="mx-0.5 inline-block w-20 border-b-[3px] border-highlight align-baseline" role="img" aria-label="blank" />
        ) : (
          <span key={i}>{piece.text}</span>
        ),
      )}
    </p>
  )
}
