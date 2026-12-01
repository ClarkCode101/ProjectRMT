import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'
import { renderPage } from '@/lib/studyRoom/pdf'
import { cn } from '@/lib/utils'

/** A small picture of one page (Split at a page), so she can spot the heading instead of guessing a page number. */
export function PageThumb({ pdf, page, selected, onClick, width = 84 }: { pdf: PDFDocumentProxy | null; page: number; selected: boolean; onClick: () => void; width?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!pdf || !canvas) return
    let task: RenderTask | null = null
    let cancelled = false
    void (async () => {
      try {
        const result = await renderPage(pdf, page, canvas, width)
        if (cancelled) {
          result.task.cancel()
          return
        }
        task = result.task
        await result.task.promise
        if (!cancelled) setDrawn(true)
      } catch {
        // cancelled, or a page that can't be drawn: the blank frame stays
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
      setDrawn(false)
    }
  }, [pdf, page, width])

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={`Page ${page}`}
      className="flex shrink-0 flex-col items-center gap-1.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
    >
      <span
        className={cn('relative block overflow-hidden rounded-md border border-ink/70 bg-white', selected && 'outline-3 outline-offset-2 outline-highlight')}
        style={{ width, height: Math.round(width * 1.3) }}
      >
        <canvas ref={canvasRef} className={cn('block transition-opacity', drawn ? 'opacity-100' : 'opacity-0')} />
      </span>
      <span className={cn('text-xs font-bold tabular-nums', selected ? 'text-foreground' : 'text-muted-foreground')}>p. {page}</span>
    </button>
  )
}
