import { Check, Combine, Ellipsis, Pencil, Scissors } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useState, type ReactNode } from 'react'
import { chapterMap, joinWithNext, pageRangeLabel, renamePart, type Part } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { ChapterMap } from './ChapterMap'
import { SplitPartDialog } from './SplitPartDialog'

const NO_PAGES_READ: ReadonlySet<number> = new Set()

/**
 * The chapter list she can fix: tap a name to rename it; "..." to split one in two or join it with the next.
 * The bar above shows the chapters' real sizes. Used when adding a PDF, in Edit chapters, and nowhere else.
 */
export function PartsEditor({ parts, onChange, pdf, color, className }: { parts: Part[]; onChange: (next: Part[]) => void; pdf: PDFDocumentProxy | null; color: string; className?: string }) {
  const [editing, setEditing] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [menu, setMenu] = useState<number | null>(null)
  const [splitting, setSplitting] = useState<number | null>(null)

  function startRename(i: number) {
    setMenu(null)
    setEditing(i)
    setDraft(parts[i].title)
  }

  function saveRename() {
    if (editing === null) return
    onChange(renamePart(parts, editing, draft))
    setEditing(null)
  }

  // Every part as wide as its pages, nothing read: just the shape of the PDF.
  const segments = chapterMap(parts, NO_PAGES_READ, 0).map((s) => ({ ...s, read: 1, current: false }))

  return (
    <div className={cn('space-y-3', className)}>
      <ChapterMap segments={segments} color={`color-mix(in srgb, ${color} 35%, white)`} size="sm" showCurrent={false} />
      <ol className="max-h-72 divide-y divide-border overflow-y-auto rounded-2xl border-2 border-ink/60" aria-label="Chapters">
        {parts.map((part, i) => {
          const pages = part.end - part.start + 1
          return (
            <li key={`${part.start}-${part.end}`} className={cn(editing === i && 'bg-highlight-soft')}>
              <div className="flex items-center gap-2.5 px-3 py-2">
                <span className="w-7 shrink-0 text-sm font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                {editing === i ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      saveRename()
                    }}
                  >
                    <input
                      // oxlint-disable-next-line jsx-a11y/no-autofocus -- she just tapped the name to rename it
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={saveRename}
                      maxLength={120}
                      aria-label={`New name for part ${i + 1}`}
                      className="min-w-0 flex-1 rounded-lg border-2 border-primary bg-card px-2.5 py-1.5 font-semibold outline-none"
                    />
                    <button type="submit" aria-label="Save name" className="flex size-9 items-center justify-center rounded-lg bg-primary text-white">
                      <Check className="size-4" aria-hidden />
                    </button>
                  </form>
                ) : (
                  <button type="button" onClick={() => startRename(i)} className="min-w-0 flex-1 truncate rounded-md py-1 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40">
                    {part.title}
                  </button>
                )}
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{pageRangeLabel(part.start, part.end)}</span>
                <button
                  type="button"
                  onClick={() => setMenu(menu === i ? null : i)}
                  aria-expanded={menu === i}
                  aria-label={`More for ${part.title}`}
                  className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/40', menu === i && 'bg-secondary text-foreground')}
                >
                  <Ellipsis className="size-5" aria-hidden />
                </button>
              </div>
              {menu === i && (
                <div className="flex flex-wrap gap-2 px-3 pb-2.5 pl-12">
                  <MenuButton icon={<Pencil className="size-4" aria-hidden />} label="Rename" onClick={() => startRename(i)} />
                  <MenuButton
                    icon={<Scissors className="size-4" aria-hidden />}
                    label="Split at a page…"
                    disabled={pages < 2}
                    onClick={() => {
                      setMenu(null)
                      setSplitting(i)
                    }}
                  />
                  <MenuButton
                    icon={<Combine className="size-4" aria-hidden />}
                    label="Join with the next one"
                    disabled={i === parts.length - 1}
                    onClick={() => {
                      setMenu(null)
                      onChange(joinWithNext(parts, i))
                    }}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <SplitPartDialog
        part={splitting === null ? null : parts[splitting]}
        parts={parts}
        pdf={pdf}
        onClose={() => setSplitting(null)}
        onSplit={(next) => {
          onChange(next)
          setSplitting(null)
        }}
      />
    </div>
  )
}

function MenuButton({ icon, label, onClick, disabled = false }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-9 items-center gap-1.5 rounded-lg border-2 border-ink bg-card px-3 text-sm font-semibold outline-none hover:bg-secondary/60 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-40"
    >
      {icon}
      {label}
    </button>
  )
}
