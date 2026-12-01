import type { MapSegment } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'

/**
 * The chapter map: one bar split into the PDF's chapters (or page ranges), each as wide as its number of pages,
 * filled in the subject color as she reads. Gold = read in this session (session report). Gold outline = where she is.
 * Like Kindle / Apple Books: it fits 5 or 40 chapters in one line, and a long chapter looks long.
 */
export function ChapterMap({
  segments,
  color,
  size = 'lg',
  tone = 'light',
  showCurrent = true,
  onPick,
  className,
}: {
  segments: MapSegment[]
  color: string
  size?: 'lg' | 'sm'
  /** dark = on the dark results panel */
  tone?: 'light' | 'dark'
  showCurrent?: boolean
  /** tapping a chapter picks it (Study Room); leave out for a picture only */
  onPick?: (index: number) => void
  className?: string
}) {
  // Many short chapters: a smaller gap so the bar isn't mostly gaps.
  const gap = segments.length > 24 ? 'gap-px' : size === 'lg' ? 'gap-1' : 'gap-0.5'
  return (
    <div className={cn('flex w-full', gap, size === 'lg' ? 'h-4' : 'h-2.5', className)} role={onPick ? undefined : 'presentation'}>
      {segments.map((s, i) => {
        const style = { flexGrow: s.pages, flexBasis: 0 }
        const inner = (
          <>
            <span className="absolute inset-y-0 left-0" style={{ width: `${s.read * 100}%`, background: color }} />
            {s.session > 0 && <span className="absolute inset-y-0 bg-highlight" style={{ left: `${s.read * 100}%`, width: `${s.session * 100}%` }} />}
          </>
        )
        const box = cn(
          'relative block min-w-1 overflow-hidden rounded-[4px]',
          tone === 'dark' ? 'bg-white/15' : 'bg-[#E6EDF1]',
          showCurrent && s.current && 'outline-2 outline-offset-2 outline-highlight',
        )
        if (!onPick) {
          return <span key={i} className={box} style={style} aria-hidden>{inner}</span>
        }
        return (
          <button
            key={i}
            type="button"
            onClick={() => onPick(i)}
            aria-label={`${s.part.title}: ${Math.round((s.read + s.session) * 100)}% read`}
            className={cn(box, 'cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/40')}
            style={style}
          >
            {inner}
          </button>
        )
      })}
    </div>
  )
}
