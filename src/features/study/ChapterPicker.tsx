import { X } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { pageRangeLabel, readInPart, type Part } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'

/**
 * Go to a chapter (reader): the chapters as a list to tap, instead of the thin segments of the map, which are
 * too small to hit on a tablet. The one she's in is marked; each shows how much is read.
 */
export function ChapterPicker({
  open,
  parts,
  read,
  current,
  chapters,
  onClose,
  onGo,
}: {
  open: boolean
  parts: readonly Part[]
  read: ReadonlySet<number>
  current: number
  /** true = chapters, false = page ranges ("parts") */
  chapters: boolean
  onClose: () => void
  onGo: (page: number) => void
}) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="chapter-picker-heading" variant="center" size="lg">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="chapter-picker-heading" className="text-2xl font-bold">
            Go to a {chapters ? 'chapter' : 'part'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mt-1 -mr-1 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <ol className="max-h-[min(30rem,60dvh)] divide-y divide-border overflow-y-auto overscroll-contain rounded-2xl border-2 border-ink/60">
          {parts.map((part, i) => {
            const pages = part.end - part.start + 1
            const done = readInPart(part, read)
            return (
              <li key={`${part.start}-${part.end}`}>
                <button
                  type="button"
                  onClick={() => onGo(part.start)}
                  aria-current={i === current ? 'true' : undefined}
                  className={cn('flex w-full items-center gap-3 px-3.5 py-3 text-left outline-none hover:bg-secondary/40 focus-visible:bg-secondary/60', i === current && 'bg-highlight-soft')}
                >
                  <span className="w-7 shrink-0 text-sm font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate', i === current && 'font-bold')}>{part.title}</span>
                    <span className="block text-xs text-muted-foreground">{pageRangeLabel(part.start, part.end)}</span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums',
                      done === pages ? 'bg-correct-soft text-correct' : i === current ? 'bg-highlight-soft text-[#8A5A00]' : 'bg-secondary text-muted-foreground',
                    )}
                  >
                    {done === pages ? 'Done' : i === current ? 'You’re here' : done > 0 ? `${Math.floor((done / pages) * 100)}% read` : `${pages} ${pages === 1 ? 'page' : 'pages'}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </Dialog>
  )
}
