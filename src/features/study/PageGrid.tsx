import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { getDeviceFile } from '@/lib/studyRoom/deviceFiles'
import { openPdf, renderPagePicture } from '@/lib/studyRoom/pdf'
import { cn } from '@/lib/utils'
import type { StudyFile } from './api'

// The Study Room's short-PDF view (12 pages or fewer): the pages themselves, as small pictures, in place of a
// chapter list that would be one row long. Read pages get a green check, unread ones are faded, her page says
// "You're here", and a tap picks the page to read from (Continue becomes "Read from p. N").
// The pictures are drawn on this device from the PDF saved here; without it, plain numbered pages.

/** PDFs this short show their pages; longer ones keep the chapter list. */
export const PAGE_GRID_MAX = 12

/** Pixels wide each page picture is drawn at (sharp up to the largest tile on a 2x screen). */
const PICTURE_WIDTH = 260
const GAP_X = 12
/** room under each row for the "You're here" label */
const GAP_Y = 30
const MAX_TILE = 170
/** Smaller than this, a page is too small to tap or recognize: the pages scroll inside their box instead. */
export const MIN_TILE = 64
/** a page's height / width before its picture is in (A4 and Letter are about this) */
const DEFAULT_RATIO = 1.3

function pagePicturesOptions(userId: string, file: StudyFile) {
  return {
    queryKey: ['study-page-pictures', userId, file.fingerprint, file.pageCount],
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async (): Promise<(string | null)[]> => {
      const saved = await getDeviceFile(userId, file.fingerprint)
      if (!saved) return []
      const pdf = await openPdf(await saved.data.arrayBuffer())
      try {
        const pictures: (string | null)[] = []
        // One at a time: drawing them all at once is heavy on an iPad's memory.
        for (let p = 1; p <= Math.min(pdf.numPages, PAGE_GRID_MAX); p++) pictures.push(await renderPagePicture(pdf, p, PICTURE_WIDTH))
        return pictures
      } finally {
        void pdf.loadingTask.destroy()
      }
    },
  }
}

/**
 * The biggest page size (and how many across) that fits `count` pages in a box `width` x `height`.
 * height = null: the box grows with its content (a phone, where the page scrolls): 3 across.
 */
export function fitTiles(count: number, width: number, height: number | null, ratio: number): { cols: number; tile: number; scroll: boolean } {
  if (count === 0 || width <= 0) return { cols: 1, tile: 0, scroll: false }
  if (height === null) {
    const cols = Math.min(count, 3)
    return { cols, tile: Math.min(MAX_TILE, (width - (cols - 1) * GAP_X) / cols), scroll: false }
  }
  let best = { cols: 1, tile: 0, scroll: false }
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols)
    const byWidth = (width - (cols - 1) * GAP_X) / cols
    const byHeight = (height - rows * GAP_Y + 8) / (rows * ratio)
    const tile = Math.min(MAX_TILE, byWidth, byHeight)
    if (tile > best.tile + 0.5) best = { cols, tile, scroll: false }
  }
  if (best.tile >= MIN_TILE) return best
  // A short box (a short screen, or zoomed in): pages stay a usable size and scroll inside the box.
  const cols = Math.max(1, Math.min(count, Math.floor((width + GAP_X) / (MIN_TILE + 16 + GAP_X))))
  return { cols, tile: Math.min(MAX_TILE, (width - (cols - 1) * GAP_X) / cols), scroll: true }
}

export function PageGrid({
  file,
  userId,
  onDevice,
  resume,
  selected,
  bounded,
  onPick,
}: {
  file: StudyFile
  userId: string
  onDevice: boolean
  /** her page (where Continue goes) */
  resume: number
  /** the page Continue starts from now (resume, or one she tapped) */
  selected: number
  /** true = the grid must fit its box (tablets and computers); false = it grows (phones) */
  bounded: boolean
  onPick: (page: number) => void
}) {
  const pictures = useQuery({ ...pagePicturesOptions(userId, file), enabled: onDevice && userId !== '' })
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [ratio, setRatio] = useState(DEFAULT_RATIO)

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const count = file.pageCount
  const { cols, tile, scroll } = fitTiles(count, box.w, bounded ? box.h : null, ratio)
  const pages = Array.from({ length: count }, (_, i) => i + 1)

  return (
    // bounded: fills what's left of the card and measures it; the grid inside never pushes it taller, and sits
    // in the middle of the space (no blank strip on one side). Phones: the grid is as tall as it needs.
    // scroll: too little room for usable pages, so they scroll inside the box (a fade at the bottom says there's more).
    // min-h-28: at least one row shows, even when the card itself has to scroll.
    <div ref={boxRef} className={cn('relative', bounded && 'min-h-28 flex-1')}>
      <ol
        aria-label="Pages"
        className={cn(
          'grid justify-center',
          bounded && 'absolute inset-0',
          bounded && (scroll ? 'overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,black_85%,transparent)]' : 'content-center'),
        )}
        // paddingTop: room for the green checks; paddingBottom: for the last row's "You're here"
        style={{ gridTemplateColumns: `repeat(${cols}, ${tile}px)`, columnGap: GAP_X, rowGap: GAP_Y - 8, paddingTop: 8, paddingBottom: GAP_Y - 8 }}
      >
        {pages.map((p) => {
          const read = file.pagesRead.has(p)
          const isHere = p === resume
          const isSelected = p === selected
          const src = pictures.data?.[p - 1] ?? null
          return (
            <li key={p} className="relative">
              <button
                type="button"
                onClick={() => onPick(p)}
                aria-pressed={isSelected}
                aria-label={`Page ${p}${read ? ', read' : ', not read yet'}${isHere ? ', you’re here' : ''}`}
                className={cn(
                  'relative block w-full overflow-hidden rounded-lg border-[1.5px] bg-card outline-none transition-[box-shadow,border-color] focus-visible:ring-3 focus-visible:ring-ring/40',
                  isSelected ? 'border-highlight ring-3 ring-highlight' : read ? 'border-primary/40' : 'border-border',
                )}
                style={{ height: tile * ratio }}
              >
                {src ? (
                  <img
                    src={src}
                    alt=""
                    className={cn('absolute inset-0 size-full object-cover object-top', !read && !isSelected && 'opacity-55')}
                    onLoad={(e) => {
                      // the real page shape, once (page 1 stands for the rest)
                      if (p !== 1) return
                      const img = e.currentTarget
                      if (img.naturalWidth > 0) setRatio(Math.min(1.6, Math.max(0.6, img.naturalHeight / img.naturalWidth)))
                    }}
                  />
                ) : (
                  // no picture (not on this device, or still drawing): a plain page
                  <span aria-hidden className={cn('absolute inset-0 flex flex-col gap-1.5 p-2.5', !read && !isSelected && 'opacity-55', pictures.isFetching && 'animate-pulse')}>
                    <span className="h-1 w-2/3 rounded bg-primary/30" />
                    <span className="h-0.5 w-full rounded bg-border" />
                    <span className="h-0.5 w-5/6 rounded bg-border" />
                    <span className="h-0.5 w-full rounded bg-border" />
                    <span className="h-0.5 w-3/5 rounded bg-border" />
                  </span>
                )}
                <span className="absolute bottom-1 left-1 rounded-md bg-card/90 px-1.5 text-xs font-bold text-muted-foreground tabular-nums">{p}</span>
              </button>
              {read && (
                <span aria-hidden className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full border-2 border-card bg-correct text-white">
                  <Check className="size-3" strokeWidth={3.5} />
                </span>
              )}
              {isHere && (
                <span aria-hidden className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-full bg-highlight-soft px-2 text-[11px] font-bold whitespace-nowrap text-[#8A5A00]">
                  You’re here
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
