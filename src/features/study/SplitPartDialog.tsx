import { Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { heroButtonClass } from '@/components/report'
import { quietButtonClass } from '@/features/plan/planStyles'
import { pageRangeLabel, splitAt, type Part } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { PageThumb } from './PageThumb'

/**
 * Split one chapter in two: pick the page the new part starts on (− / +, a number, or a tap on a page picture),
 * see the two parts, name the new one. `pdf` = null: no pictures (the file isn't on this device), the rest works.
 */
export function SplitPartDialog({ part, parts, pdf, onSplit, onClose }: { part: Part | null; parts: Part[]; pdf: PDFDocumentProxy | null; onSplit: (next: Part[]) => void; onClose: () => void }) {
  return (
    <Dialog open={part !== null} onClose={onClose} labelledBy="split-heading" variant="bottom" size="lg">
      {part && <SplitForm key={`${part.start}-${part.end}`} part={part} parts={parts} pdf={pdf} onSplit={onSplit} onClose={onClose} />}
    </Dialog>
  )
}

function SplitForm({ part, parts, pdf, onSplit, onClose }: { part: Part; parts: Part[]; pdf: PDFDocumentProxy | null; onSplit: (next: Part[]) => void; onClose: () => void }) {
  const first = part.start + 1
  const last = part.end
  const [page, setPage] = useState(() => Math.min(last, part.start + Math.max(1, Math.floor((part.end - part.start + 1) / 2))))
  const [name, setName] = useState('')
  const set = (p: number) => setPage(Math.min(last, Math.max(first, Math.round(p) || first)))
  // The page chosen, one before it and two after it (inside the chapter): the pictures to compare.
  const around = [page - 1, page, page + 1, page + 2].filter((p) => p >= part.start && p <= last)

  return (
    <div className="space-y-5">
      <div>
        <h2 id="split-heading" className="text-2xl font-bold break-words">
          Split “{part.title}”
        </h2>
        <p className="text-muted-foreground">
          {pageRangeLabel(part.start, part.end)} · {part.end - part.start + 1} pages
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor="split-page" className="block text-xs font-bold tracking-wide text-muted-foreground uppercase">
          The new part starts on
        </label>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => set(page - 1)} disabled={page <= first} aria-label="One page earlier" className={cn(quietButtonClass, 'size-12 px-0 disabled:opacity-40')}>
            <Minus className="size-5" aria-hidden />
          </button>
          <span className="flex items-baseline gap-1 font-heading text-2xl font-bold">
            p.
            <input
              id="split-page"
              type="number"
              inputMode="numeric"
              min={first}
              max={last}
              value={page}
              onChange={(e) => set(Number(e.target.value))}
              className="w-24 rounded-lg border-2 border-input bg-card px-2 py-1 text-center tabular-nums outline-none focus:border-primary"
            />
          </span>
          <button type="button" onClick={() => set(page + 1)} disabled={page >= last} aria-label="One page later" className={cn(quietButtonClass, 'size-12 px-0 disabled:opacity-40')}>
            <Plus className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      {pdf && (
        <div className="flex items-start justify-center gap-3 overflow-x-auto py-1">
          {around.map((p) => (
            <div key={p} className="flex items-start gap-3">
              {p === page && <span className="mt-1 h-28 w-1 shrink-0 rounded-full bg-foreground" aria-hidden />}
              <PageThumb pdf={pdf} page={p} selected={p === page} onClick={() => set(p === part.start ? first : p)} />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2 rounded-2xl border-2 border-ink/60 bg-secondary/30 p-3.5">
        <p className="flex justify-between gap-3">
          <span className="min-w-0 truncate">{part.title}</span>
          <span className="shrink-0 text-sm text-muted-foreground">{pageRangeLabel(part.start, page - 1)}</span>
        </p>
        <div className="flex items-center justify-between gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name the new part (optional)"
            aria-label="Name of the new part"
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg border-2 border-input bg-card px-3 py-2 font-semibold outline-none focus:border-primary"
          />
          <span className="shrink-0 text-sm font-semibold text-muted-foreground">{pageRangeLabel(page, part.end)}</span>
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={cn(quietButtonClass, 'h-12')}>
          Cancel
        </button>
        <button type="button" onClick={() => onSplit(splitAt(parts, page, name))} className={cn(heroButtonClass, 'focus-visible:ring-ring/50')}>
          Split here
        </button>
      </div>
    </div>
  )
}
