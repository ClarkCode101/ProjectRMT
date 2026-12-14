import { ChevronLeft, ChevronRight, Layers, Moon, MoveHorizontal, RectangleVertical, Scissors, Sun, ZoomIn } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ExitButton } from '@/components/ExitButton'
import { FullPageMessage } from '@/components/FullPageMessage'
import { useFocusMode } from '@/components/layoutContext'
import { useAuth } from '@/features/auth/authContext'
import { setStudying } from '@/lib/presence'
import { getDeviceFile } from '@/lib/studyRoom/deviceFiles'
import { cleanQuote, MAX_QUOTE_CHARS, pageRects, type Rect } from '@/lib/studyRoom/cards'
import { openPdf, pageSize, renderPage, renderTextLayer, UnreadablePdfError } from '@/lib/studyRoom/pdf'
import { keepSelectionTidy } from '@/lib/studyRoom/tidySelection'
import { chapterMap, hasChapters, partIndexOf, partPosition, readInPart, READ_AFTER_MS, resumePage } from '@/lib/studyRoom/progress'
import { cn } from '@/lib/utils'
import { markCardTipSeen, readingDaysOptions, saveProgress, saveSession, studyCardsOptions, studyFilesOptions, useStudyCards, useStudyFiles, type StudyCard, type StudyFile } from './api'
import { CardHowTo } from './CardHowTo'
import { CardsSheet, CardViewDialog } from './CardsSheet'
import { editDraft } from './cardDraft'
import { MakeCardDialog, type CardDraft } from './MakeCardDialog'
import { ChapterMap } from './ChapterMap'
import { ChapterPicker } from './ChapterPicker'
import { selectFirstLine, wholeSentences } from './sentenceSelection'
import { NewPartDialog } from './NewPartDialog'
import { subjectColor } from './subjectColor'
import { SessionReport, type SessionSummary } from './SessionReport'
import type { ReadingSaved } from './SavedNote'

const DARK_KEY = 'projectrmt:study-dark'
const FIT_KEY = 'projectrmt:study-fit'

/** How a page fits the screen: the whole page, or the page as wide as the screen (scroll down it). */
type Fit = 'page' | 'width'

/** Her choice on this device, or null: then landscape shows the whole page and portrait the page width. */
function readFit(): Fit | null {
  try {
    const saved = localStorage.getItem(FIT_KEY)
    return saved === 'page' || saved === 'width' ? saved : null
  } catch {
    return null
  }
}
/** No tap, swipe or key for this long: the timer stops and asks "Still reading?" (an iPad left open isn't study time). */
const IDLE_MS = 5 * 60_000
/** Progress is sent every so often while reading, so closing the app loses at most this much. */
const SAVE_EVERY_MS = 30_000
/** A sitting shorter than this with no page read is just a peek: no report, nothing saved as a session. */
const MIN_SESSION_MS = 30_000

function readDark(): boolean {
  try {
    return localStorage.getItem(DARK_KEY) === '1'
  } catch {
    return false
  }
}

/** The Study Room reader: loads her PDF from this device, then the reading screen (and its report at the end). */
export default function ReaderPage() {
  useFocusMode(true)
  const { fileId } = useParams()
  const [params] = useSearchParams()
  const { session } = useAuth()
  const userId = session?.user.id ?? ''
  const files = useStudyFiles()
  const file = files.data?.find((f) => f.id === fileId) ?? null
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // A new sitting each time she taps "Keep reading" on the report.
  const [run, setRun] = useState(0)
  // After "Keep reading": start where the last sitting stopped (not the page in the address).
  const [resumeAt, setResumeAt] = useState<number | null>(null)

  const fingerprint = file?.fingerprint
  useEffect(() => {
    if (!fingerprint || !userId) return
    let cancelled = false
    let opened: PDFDocumentProxy | null = null
    void (async () => {
      const saved = await getDeviceFile(userId, fingerprint)
      if (!saved) {
        if (!cancelled) setLoadError('This PDF isn’t on this device yet. Go back to the Study Room and add the same file to keep reading.')
        return
      }
      try {
        opened = await openPdf(await saved.data.arrayBuffer())
        if (cancelled) void opened.loadingTask.destroy()
        else setPdf(opened)
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof UnreadablePdfError ? e.message : 'This PDF couldn’t be opened.')
      }
    })()
    return () => {
      cancelled = true
      if (opened) void opened.loadingTask.destroy()
    }
  }, [fingerprint, userId])

  if (files.isPending) return <FullPageMessage>Opening your PDF…</FullPageMessage>
  if (files.isError) return <FullPageMessage>Couldn’t load your Study Room. Check your internet connection, then refresh.</FullPageMessage>
  if (!file) return <ReaderMessage text="This PDF isn’t in your Study Room anymore." />
  if (loadError) return <ReaderMessage text={loadError} />
  if (!pdf) return <FullPageMessage>Opening your PDF…</FullPageMessage>

  const startPage = resumePage(resumeAt ?? (Number(params.get('page')) || file.lastPage), file.pageCount)
  return (
    <Reader
      key={run}
      file={file}
      pdf={pdf}
      startPage={startPage}
      onKeepReading={(page) => {
        setResumeAt(page)
        setRun((r) => r + 1)
      }}
    />
  )
}

function ReaderMessage({ text }: { text: string }) {
  return (
    <div className="mx-auto max-w-md space-y-4 pt-16 text-center">
      <p className="text-lg">{text}</p>
      <Link to="/study" className="inline-flex h-11 items-center rounded-2xl border-2 border-ink bg-card px-5 font-heading font-semibold shadow-toon-sm">
        Back to Study Room
      </Link>
    </div>
  )
}

function Reader({ file, pdf, startPage, onKeepReading }: { file: StudyFile; pdf: PDFDocumentProxy; startPage: number; onKeepReading: (page: number) => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const color = subjectColor(file.subject)
  const chapters = hasChapters(file.parts)
  const [page, setPage] = useState(startPage)
  const [dark, setDark] = useState(readDark)
  const [summary, setSummary] = useState<SessionSummary | null>(null)

  // ---------- What she has read this sitting ----------
  const [sessionPages, setSessionPages] = useState<ReadonlySet<number>>(() => new Set()) // every page read now (re-reads too)
  // What she had read BEFORE this sitting, fixed when it starts. The saved file refreshes while reading (New part)
  // and right after Finish; comparing with it then would count this sitting's pages as "read before".
  const [readBefore] = useState<ReadonlySet<number>>(() => file.pagesRead)
  const allRead = useMemo(() => new Set([...readBefore, ...sessionPages]), [readBefore, sessionPages])
  const [startedAt] = useState(() => new Date())

  // ---------- Time: only while the page is on screen and she isn't away ----------
  const [activeMs, setActiveMs] = useState(0)
  const [idle, setIdle] = useState(false)
  const lastActivity = useRef(0)
  const touch = useCallback(() => {
    lastActivity.current = Date.now()
    setIdle(false)
  }, [])
  useEffect(() => {
    lastActivity.current = Date.now()
    let last = Date.now()
    const timer = window.setInterval(() => {
      const now = Date.now()
      const step = Math.min(now - last, 5000) // a sleeping iPad doesn't add hours
      last = now
      if (document.visibilityState !== 'visible') return
      if (now - lastActivity.current > IDLE_MS) {
        setIdle(true)
        return
      }
      setActiveMs((ms) => ms + step)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  // "N studying now" for classmates, while the reader is open.
  useEffect(() => {
    setStudying(true)
    return () => setStudying(false)
  }, [])

  // ---------- A page counts as read after a few seconds on screen ----------
  const [rendered, setRendered] = useState(0) // the page number now drawn on screen
  useEffect(() => {
    if (summary || idle || rendered !== page) return
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') return
      setSessionPages((s) => (s.has(page) ? s : new Set([...s, page])))
    }, READ_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [page, rendered, idle, summary])

  // ---------- Saving: every 30 seconds, and at the end ----------
  const sent = useRef({ pages: new Set<number>(), ms: 0, lastPage: startPage })
  const latest = useRef({ sessionPages, page, activeMs })
  useEffect(() => {
    latest.current = { sessionPages, page, activeMs }
  })
  const save = useCallback(async () => {
    const { sessionPages: pages, page: at, activeMs: ms } = latest.current
    const fresh = [...pages].filter((p) => !sent.current.pages.has(p))
    const seconds = Math.round((ms - sent.current.ms) / 1000)
    if (fresh.length === 0 && seconds <= 0 && at === sent.current.lastPage) return // nothing new to send
    fresh.forEach((p) => sent.current.pages.add(p))
    sent.current.ms += seconds * 1000
    sent.current.lastPage = at
    await saveProgress(file.id, { pages: fresh, lastPage: at, seconds })
  }, [file.id])
  // Leaving without Finish (browser Back, another page): what's left is saved too.
  useEffect(() => () => void save(), [save])
  useEffect(() => {
    const timer = window.setInterval(() => void save(), SAVE_EVERY_MS)
    // Leaving the app (home button, app switcher): save now, it may not come back.
    const onHide = () => {
      if (document.visibilityState === 'hidden') void save()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [save])

  const finishing = useRef(false)
  /**
   * Leaving the reader (X, or Finish on the "chapter done" card or the "Still reading?" sheet). Everything is saved.
   * The report only shows when this sitting finished a chapter or part; otherwise straight back to the Study Room,
   * with a small "Saved" note there (a report after every peek got in the way of leaving).
   */
  async function finish() {
    if (finishing.current) return // tapped twice: one sitting, saved once
    finishing.current = true
    await save()
    // The shelf (and "Keep reading") must see what was just read.
    void queryClient.invalidateQueries({ queryKey: studyFilesOptions.queryKey })
    const { sessionPages: pages, activeMs: ms, page: at } = latest.current
    const fresh = [...pages].filter((p) => !readBefore.has(p))
    if (ms < MIN_SESSION_MS && pages.size === 0) {
      navigate('/study')
      return
    }
    const ended = new Date()
    // Save the sitting, then refresh the reading days (Home streak, This week) so today's reading shows there.
    void saveSession({
      fileId: file.id,
      startedAt: startedAt.toISOString(),
      endedAt: ended.toISOString(),
      seconds: Math.round(ms / 1000),
      firstPage: startPage,
      lastPage: at,
      pagesRead: fresh.length,
    }).then(() => queryClient.invalidateQueries({ queryKey: readingDaysOptions.queryKey }))
    const all = new Set([...readBefore, ...pages])
    const finishedPart = file.parts.some((p) => readInPart(p, all) === p.end - p.start + 1 && readInPart(p, readBefore) < p.end - p.start + 1)
    if (!finishedPart) {
      const saved: ReadingSaved = { pages: pages.size, seconds: Math.round(ms / 1000) }
      navigate('/study', { state: { readingSaved: saved } })
      return
    }
    setSummary({ pages: new Set(pages), newPages: new Set(fresh), seconds: Math.round(ms / 1000), firstPage: startPage, lastPage: at })
  }

  // ---------- Drawing the page ----------
  const areaRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The invisible text over the page (select a sentence → Make a card). false = a scanned page.
  const textRef = useRef<HTMLDivElement>(null)
  const [hasText, setHasText] = useState(true)
  const [area, setArea] = useState({ w: 0, h: 0 })
  const [pageHeight, setPageHeight] = useState(0)
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [summary])
  // Landscape iPad: a page as wide as the screen is twice as tall as it, so the whole page is the default there.
  const [fitChoice, setFitChoice] = useState<Fit | null>(readFit)
  const fit: Fit = fitChoice ?? (area.w > area.h ? 'page' : 'width')
  // Phones: a book page as wide as a phone has tiny text, so it can be zoomed (and scrolled sideways). 1 = off.
  const phone = area.w > 0 && area.w < 640
  const [zoom, setZoom] = useState(1)
  const zoomed = phone && zoom > 1
  function toggleFit() {
    const next: Fit = fit === 'page' ? 'width' : 'page'
    setFitChoice(next)
    try {
      localStorage.setItem(FIT_KEY, next)
    } catch {
      // not remembered
    }
  }

  // Drawings take turns on the one canvas: pdf.js fails when two draw on it at once (quick page turns).
  const drawQueue = useRef<Promise<void>>(Promise.resolve())
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || area.w <= 0) return
    const textLayer = textRef.current
    let task: RenderTask | null = null
    let cancelText: (() => void) | null = null
    let cancelled = false
    drawQueue.current = drawQueue.current.then(async () => {
      if (cancelled) return // a newer page was asked for while waiting
      try {
        // The page's width on screen: the whole page fits (height too), or as wide as the screen allows.
        const size = await pageSize(pdf, page)
        const fitWidth = Math.min(area.w - 24, 920)
        // A phone always shows the page width (the whole page would be unreadable), zoomed if she chose to.
        const width = phone
          ? Math.floor(fitWidth * zoom)
          : Math.max(120, Math.floor(fit === 'page' ? Math.min(fitWidth, ((area.h - 40) * size.width) / size.height) : fitWidth))
        const result = await renderPage(pdf, page, canvas, width)
        task = result.task
        if (cancelled) task.cancel()
        else setPageHeight(result.cssHeight)
        await result.task.promise
        if (!cancelled) setRendered(page)
        // Then the text to select, laid over the page at the same size.
        if (!cancelled && textLayer) {
          const layer = await renderTextLayer(pdf, page, textLayer, width)
          cancelText = layer.cancel
          if (!cancelled) setHasText(layer.hasText)
        }
        // Get the next page ready, so turning feels instant.
        if (!cancelled && page < pdf.numPages) void pdf.getPage(page + 1)
      } catch {
        // cancelled by a quick page turn; the newer page draws itself
      }
    })
    return () => {
      cancelled = true
      task?.cancel()
      cancelText?.()
      textLayer?.replaceChildren() // no old page's text over the new page while it draws
    }
  }, [pdf, page, area, fit, phone, zoom, summary])

  // ---------- Cards from what she reads ----------
  const allCards = useStudyCards()
  const cardsLoaded = useQuery(studyCardsOptions).isSuccess
  // ---------- Teaching it: nothing on a page says its text can be selected ----------
  // A coach card the first time she reads (once per account), and a gold dot on Cards until her first card.
  const tipSeen = useAuth().session?.user.user_metadata?.card_tip_seen === true
  const [tipClosed, setTipClosed] = useState(false)
  const noCardsYet = cardsLoaded && allCards.length === 0
  function closeTip() {
    setTipClosed(true)
    void markCardTipSeen().catch(() => {}) // offline: it shows once more next time, that's fine
  }
  /** Picks a line on the page and shows the real Make a card bar, so she does it once herself. */
  function showMe() {
    touch()
    selectFirstLine(textRef.current)
  }
  const pageRef = useRef(page)
  useEffect(() => {
    pageRef.current = page
  }, [page])
  const cards = useMemo(() => allCards.filter((c) => c.fileId === file.id), [allCards, file.id])
  const pageCards = cards.filter((c) => c.page === page && c.rects.length > 0)
  // The sentence she has selected on this page (kept when the selection collapses as she taps the button).
  const [picked, setSelection] = useState<{ text: string; rects: Rect[]; page: number; range: Range } | null>(null)
  // Only on the page it was made on (a page turn leaves it behind).
  const selection = picked?.page === page ? picked : null
  const [draft, setDraft] = useState<CardDraft | null>(null)
  const [cardsOpen, setCardsOpen] = useState(false)
  const [viewCard, setViewCard] = useState<StudyCard | null>(null)
  useEffect(() => {
    function onSelection() {
      const layer = textRef.current
      const sel = window.getSelection()
      if (!layer || !sel || sel.rangeCount === 0 || sel.isCollapsed) return
      const whole = sel.getRangeAt(0)
      if (!whole.intersectsNode(layer)) return
      // A drag over a gap between words can run the selection past the page (into the bars around it).
      // Keep only the part on the page, and always the latest, so the card is never made from a stale bit.
      const range = whole.cloneRange()
      if (!layer.contains(range.startContainer)) range.setStart(layer, 0)
      if (!layer.contains(range.endContainer)) range.setEnd(layer, layer.childNodes.length)
      const text = cleanQuote(range.toString())
      if (!text) return
      setSelection({ text, rects: pageRects([...range.getClientRects()], layer.getBoundingClientRect()), page: pageRef.current, range: range.cloneRange() })
    }
    document.addEventListener('selectionchange', onSelection)
    return () => document.removeEventListener('selectionchange', onSelection)
  }, [])
  // A drag over empty space (between lines or columns) must not select the rest of the page.
  useEffect(() => (textRef.current ? keepSelectionTidy(textRef.current) : undefined), [])
  function clearSelection() {
    window.getSelection()?.removeAllRanges()
    setSelection(null)
  }

  const go = useCallback(
    (to: number) => {
      touch()
      const next = Math.min(Math.max(1, to), file.pageCount)
      setPage((current) => {
        if (next !== current) areaRef.current?.scrollTo({ top: 0 })
        return next
      })
    },
    [file.pageCount, touch],
  )

  // Arrow keys / Page Up / Page Down on a keyboard (iPad keyboard case, computer).
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (summary) return
      // Typing a part's name, or any dialog open: the arrow keys belong to it, not to turning pages.
      if (document.querySelector('dialog[open]') || (event.target instanceof HTMLElement && event.target.closest('input, textarea'))) return
      if (event.key === 'ArrowRight' || event.key === 'PageDown') go(page + 1)
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') go(page - 1)
      else touch()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, page, summary, touch])

  // Swipe left/right to turn; a tap on the left or right edge turns too.
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null)
  function onPointerDown(event: ReactPointerEvent) {
    touch()
    swipe.current = { x: event.clientX, y: event.clientY, t: event.timeStamp }
  }
  function onPointerUp(event: ReactPointerEvent) {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    // Selecting text (drag to select) must not turn the page.
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    // Swipe to turn is for fingers only: with a mouse or trackpad a drag is for selecting text (a drag that
    // started on a gap selects nothing, and must not turn the page). They have the arrows, the edges and the keys.
    // Zoomed on a phone, a sideways swipe scrolls the page instead (the edges and arrows still turn it).
    if (event.pointerType === 'touch' && !zoomed && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      go(dx < 0 ? page + 1 : page - 1)
      return
    }
    // A tap (no movement, quick): the outer 20% of each side turns the page.
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && event.timeStamp - start.t < 400) {
      // A tap on a yellow mark: that card.
      const layerBox = textRef.current?.getBoundingClientRect()
      if (layerBox && layerBox.width > 0) {
        const px = (event.clientX - layerBox.left) / layerBox.width
        const py = (event.clientY - layerBox.top) / layerBox.height
        const hit = pageCards.find((c) => c.rects.some(([x, y, w, h]) => px >= x && px <= x + w && py >= y - 0.005 && py <= y + h + 0.005))
        if (hit) {
          setSelection(null)
          setViewCard(hit)
          return
        }
      }
      if (selection) {
        setSelection(null) // a tap elsewhere ends the selection, without turning the page
        return
      }
      const box = areaRef.current?.getBoundingClientRect()
      if (!box) return
      const x = (event.clientX - box.left) / box.width
      if (x < 0.2) go(page - 1)
      else if (x > 0.8) go(page + 1)
    }
  }

  function toggleDark() {
    setDark((d) => {
      try {
        localStorage.setItem(DARK_KEY, d ? '0' : '1')
      } catch {
        // not remembered
      }
      return !d
    })
  }

  const [newPart, setNewPart] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)

  const currentIndex = partIndexOf(file.parts, page)
  const part = file.parts[currentIndex]
  const segments = useMemo(() => chapterMap(file.parts, allRead, page), [file.parts, allRead, page])
  const partPages = part ? part.end - part.start + 1 : 0
  const partShare = part ? readInPart(part, allRead) / partPages : 0
  // No goal to set before reading: the chapter itself is the finish line (like Kindle's "pages left in chapter").
  const pagesLeft = part ? partPages - readInPart(part, allRead) : 0
  const unit = chapters ? 'chapter' : 'part'

  // A chapter read to its last page in this sitting: a natural moment to stop, said once per chapter.
  const finishedNow = useMemo(
    () => file.parts.filter((p) => readInPart(p, allRead) === p.end - p.start + 1 && readInPart(p, readBefore) < p.end - p.start + 1),
    [file.parts, allRead, readBefore],
  )
  const [doneSeen, setDoneSeen] = useState<ReadonlySet<number>>(() => new Set())
  const doneToShow = finishedNow.filter((p) => !doneSeen.has(p.start)).at(-1) ?? null

  if (summary) {
    return (
      <SessionReport
        file={{ ...file, pagesRead: readBefore }}
        summary={summary}
        onBack={() => navigate('/study')}
        onKeepReading={async () => {
          // The next sitting must start from what is saved now, so these pages don't count as new again.
          await queryClient.refetchQueries({ queryKey: studyFilesOptions.queryKey })
          onKeepReading(summary.lastPage)
        }}
      />
    )
  }

  return (
    <div className={cn('fixed inset-0 z-20 flex flex-col', dark ? 'bg-[#11181C] text-white' : 'bg-[#ECF1F4]')}>
      {/* Top bar: leave (the only way out: X and a separate Finish both meant "I'm done"), where she is
          (and the pages left in this chapter), zoom, fit, dark mode */}
      <header className={cn('flex shrink-0 items-center gap-3 border-b px-3 pt-[env(safe-area-inset-top)] sm:px-5', dark ? 'border-white/10 bg-[#182227]' : 'border-border bg-card')}>
        <div className="flex h-16 w-full items-center gap-3">
          <ExitButton onClick={() => void finish()} tone={dark ? 'dark' : 'light'} compact />
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading font-bold">{file.name}</p>
            <p className={cn('truncate text-sm', dark ? 'text-white/60' : 'text-muted-foreground')}>
              {/* Phones: just the page and what's left (the chapter's name is on the bar at the bottom). */}
              <span className="max-sm:hidden">{part?.title} · </span>p. {page} of {file.pageCount}
              {part && (
                <>
                  {' · '}
                  {pagesLeft === 0 ? `${unit} read` : `${pagesLeft} ${pagesLeft === 1 ? 'page' : 'pages'} left`}
                  <span className="max-sm:hidden">{pagesLeft === 0 ? '' : ` in this ${unit}`}</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              touch()
              setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))
            }}
            aria-label={`Zoom: ${zoom === 1 ? 'off' : `${zoom} times`}. Tap to change`}
            className={cn('flex h-11 items-center gap-1 rounded-xl border-2 px-2.5 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:hidden', dark ? 'border-white/20' : 'border-ink bg-card', zoom > 1 && 'border-highlight bg-highlight-soft text-foreground')}
          >
            <ZoomIn className="size-5" aria-hidden />
            {zoom > 1 && `${zoom}×`}
          </button>
          <button
            type="button"
            onClick={toggleFit}
            aria-label={fit === 'page' ? 'Showing the whole page. Show it as wide as the screen' : 'Showing the page as wide as the screen. Show the whole page'}
            className={cn('flex h-11 items-center gap-2 rounded-xl border-2 px-3 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/40 max-sm:hidden', dark ? 'border-white/20' : 'border-ink bg-card')}
          >
            {fit === 'page' ? <RectangleVertical className="size-5" aria-hidden /> : <MoveHorizontal className="size-5" aria-hidden />}
            <span className="max-sm:hidden">{fit === 'page' ? 'Whole page' : 'Page width'}</span>
          </button>
          <button
            type="button"
            onClick={toggleDark}
            aria-label={dark ? 'Light page' : 'Dark page for night reading'}
            className={cn('flex size-11 items-center justify-center rounded-xl border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/40', dark ? 'border-white/20' : 'border-ink bg-card')}
          >
            {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
          </button>
        </div>
      </header>

      {/* The page */}
      <div
        ref={areaRef}
        className={cn('relative flex-1 overscroll-contain', zoomed ? 'overflow-auto' : 'touch-pan-y overflow-y-auto')}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onScroll={touch}
      >
        <div className={cn('flex min-h-full items-start px-3 py-4', zoomed ? 'w-max' : 'justify-center')}>
          <div className="relative" style={{ minHeight: pageHeight || undefined }}>
            <canvas
              ref={canvasRef}
              aria-label={`Page ${page} of ${file.pageCount}`}
              className={cn('block bg-white shadow-[0_6px_24px_rgb(14_42_54/0.12)]', dark && 'invert-[0.88] hue-rotate-180')}
            />
            {/* Yellow marks: a card was made from these sentences (tap one to see it). Under the text, so selecting still works. */}
            {rendered === page &&
              pageCards.flatMap((c) =>
                c.rects.map(([x, y, w, h], i) => (
                  <span
                    key={`${c.id}-${i}`}
                    aria-hidden
                    className={cn('pointer-events-none absolute rounded-[2px]', dark ? 'bg-highlight/45' : 'bg-highlight/40 mix-blend-multiply')}
                    style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
                  />
                )),
              )}
            <div ref={textRef} className="textLayer" />
          </div>
        </div>
        {/* The first time she reads: how to make a card, in thumb reach, over the bottom of the page.
            sticky + h-0: stays at the bottom of the view while the page scrolls, and adds no scroll height. */}
        {!tipSeen && !tipClosed && noCardsYet && hasText && rendered === page && !selection && !draft && (
          <div className="pointer-events-none sticky bottom-0 z-20 h-0">
            <div
              role="region"
              aria-label="How to make a card"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute inset-x-3 bottom-3 mx-auto max-w-xl space-y-3 rounded-2xl border-[2.5px] border-ink bg-card p-4 text-foreground shadow-toon"
            >
              <p className="font-heading text-lg font-bold">Turn what you read into flashcards</p>
              <CardHowTo />
              <div className="grid gap-2.5 sm:grid-cols-[1fr_1.6fr]">
                <button type="button" onClick={closeTip} className="h-12 rounded-xl border-2 border-border font-heading font-bold max-sm:order-2">
                  Got it
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeTip()
                    showMe()
                  }}
                  className="h-12 rounded-xl border-2 border-ink bg-highlight font-heading font-bold shadow-toon-sm active:translate-y-[3px] active:shadow-none"
                >
                  Try it on this page
                </button>
              </div>
            </div>
          </div>
        )}
        <EdgeButton side="left" disabled={page <= 1} onClick={() => go(page - 1)} dark={dark} />
        <EdgeButton side="right" disabled={page >= file.pageCount} onClick={() => go(page + 1)} dark={dark} />
      </div>

      {doneToShow && (
        <div role="status" className="absolute inset-x-4 bottom-28 z-10 mx-auto flex max-w-md items-center gap-3 rounded-2xl border-2 border-ink bg-highlight-soft px-4 py-3 text-foreground shadow-toon">
          <p className="min-w-0 flex-1 font-semibold">
            <span className="block truncate">{doneToShow.title}</span>
            <span className="text-sm font-normal text-muted-foreground">Done. Finish now, or keep going.</span>
          </p>
          <button type="button" onClick={() => setDoneSeen((s) => new Set([...s, doneToShow.start]))} className="rounded-lg px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-black/5">
            Keep going
          </button>
          <button type="button" onClick={() => void finish()} className="rounded-xl border-2 border-ink bg-highlight px-3 py-1.5 font-heading font-bold">
            Finish
          </button>
        </div>
      )}

      {/* A sentence selected: the action sits here, clear of Safari's own menu (Copy, Look Up) by the text. */}
      {selection && !draft && (
        <div className="flex shrink-0 items-center gap-3 bg-foreground px-4 py-3 text-white sm:px-6" role="region" aria-label="Selected text">
          <p className="min-w-0 flex-1 text-sm text-white/80">
            {selection.text.length > MAX_QUOTE_CHARS ? (
              'That’s a lot for one card. Select up to about three sentences.'
            ) : (
              <>
                <span className="font-bold text-white">Selected.</span>
                <span className="max-sm:hidden"> Turn it into a card to remember it.</span>
              </>
            )}
          </p>
          <button type="button" onClick={clearSelection} className="h-11 rounded-xl border-2 border-white/30 px-3.5 font-heading text-sm font-bold">
            Cancel
          </button>
          <button
            type="button"
            disabled={selection.text.length > MAX_QUOTE_CHARS}
            onClick={() => {
              touch()
              // A card from half a sentence makes no sense later: grow it to whole sentences (she can switch back).
              const layer = textRef.current
              const whole = layer ? wholeSentences(layer, selection.range, selection.text) : null
              const grew = whole !== null && whole.text !== selection.text && whole.text.length <= MAX_QUOTE_CHARS && layer !== null
              setDraft({
                fileId: file.id,
                fileName: file.name,
                page,
                quote: grew ? whole.text : selection.text,
                rects: grew ? pageRects(whole.boxes, layer.getBoundingClientRect()) : selection.rects,
                selectionOnly: grew ? { quote: selection.text, rects: selection.rects } : undefined,
              })
            }}
            className="h-11 rounded-xl border-2 border-ink bg-highlight px-4 font-heading font-bold text-foreground disabled:opacity-50"
          >
            Make a card
          </button>
        </div>
      )}

      {/* Bottom: the chapter map for the whole PDF (tap a chapter to jump to it) */}
      <footer className={cn('shrink-0 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6', dark ? 'border-white/10 bg-[#182227]' : 'border-border bg-card')}>
        {/* Phones: the map on its own line, the buttons under it (side by side they squeeze the map to nothing). */}
        <div className="flex items-center gap-4 max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-2.5">
          <div className="min-w-0 flex-1 max-sm:basis-full">
            {/* The map is too thin to tap one chapter on a tablet: the whole bar opens the list of chapters. */}
            <button
              type="button"
              onClick={() => {
                touch()
                setPickerOpen(true)
              }}
              disabled={file.parts.length < 2}
              aria-label={`Go to a ${chapters ? 'chapter' : 'part'}`}
              className="block w-full rounded-lg py-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-default"
            >
              <ChapterMap segments={segments} color={color} size="sm" tone={dark ? 'dark' : 'light'} />
              <span className={cn('mt-2 flex justify-between gap-3 text-xs font-semibold', dark ? 'text-white/60' : 'text-muted-foreground')}>
                <span className="truncate">
                  {file.parts.length > 1 ? `${partPosition(file.parts, currentIndex, chapters)} · ` : ''}
                  {Math.floor(partShare * 100)}% read
                </span>
                {file.parts.length > 1 && <span className={cn('shrink-0 font-bold', dark ? 'text-white/80' : 'text-primary')}>{chapters ? 'Chapters' : 'Parts'} ›</span>}
              </span>
            </button>
          </div>
          {/* A labeled button (scissors alone wouldn't say what it does): a new part starts on this page. */}
          <button
            type="button"
            onClick={() => {
              touch()
              setNewPart(true)
            }}
            className={cn('flex h-11 shrink-0 items-center gap-2 rounded-xl border-2 px-3.5 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/40', dark ? 'border-white/20' : 'border-ink bg-card')}
          >
            <Scissors className="size-4" aria-hidden />
            New part
          </button>
          {/* This PDF's cards, and a typed card for this page (the way on a scanned page). */}
          <button
            type="button"
            onClick={() => {
              touch()
              setCardsOpen(true)
            }}
            className={cn('relative flex h-11 shrink-0 items-center gap-2 rounded-xl border-2 px-3.5 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/40', dark ? 'border-white/20' : 'border-ink bg-card')}
          >
            <Layers className="size-4" aria-hidden />
            Cards
            {cards.length > 0 && <span className="absolute -top-2 -right-2 rounded-full border-2 border-ink bg-highlight px-1.5 text-[11px] leading-4 text-foreground tabular-nums">{cards.length}</span>}
            {/* no cards anywhere yet: a gold dot says there's something to find here */}
            {noCardsYet && <span className="absolute -top-1.5 -right-1.5 size-3.5 rounded-full border-2 border-card bg-highlight" aria-hidden />}
          </button>
        </div>
      </footer>

      <NewPartDialog file={file} page={page} open={newPart} onClose={() => setNewPart(false)} />
      <ChapterPicker
        open={pickerOpen}
        parts={file.parts}
        read={allRead}
        current={currentIndex}
        chapters={chapters}
        onClose={() => setPickerOpen(false)}
        onGo={(p) => {
          setPickerOpen(false)
          go(p)
        }}
      />
      <CardsSheet
        open={cardsOpen}
        cards={cards}
        page={page}
        hasText={hasText}
        onClose={() => setCardsOpen(false)}
        onGo={(p) => {
          setCardsOpen(false)
          go(p)
        }}
        onType={() => {
          setCardsOpen(false)
          setDraft({ fileId: file.id, fileName: file.name, page, quote: null, rects: [] })
        }}
        onShowMe={() => {
          setCardsOpen(false)
          showMe()
        }}
        onEdit={(card) => {
          setCardsOpen(false)
          setDraft(editDraft(card, file.name))
        }}
      />
      <MakeCardDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={() => {
          setDraft(null)
          clearSelection()
        }}
      />
      <CardViewDialog
        card={viewCard}
        onClose={() => setViewCard(null)}
        onEdit={(card) => {
          setViewCard(null)
          setDraft(editDraft(card, file.name))
        }}
      />

      {idle && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-6">
          <div className="max-w-sm space-y-4 rounded-3xl border-2 border-ink bg-card p-6 text-center text-foreground shadow-toon">
            <h2 className="text-xl font-bold">Still reading?</h2>
            <p className="text-muted-foreground">The timer stopped after 5 minutes with no page turn, so your study time stays honest.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => void finish()} className="h-11 rounded-2xl border-2 border-ink bg-card font-heading font-semibold">
                Finish
              </button>
              <button type="button" onClick={touch} className="h-11 rounded-2xl border-2 border-ink bg-highlight font-heading font-bold">
                Keep reading
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function EdgeButton({ side, disabled, onClick, dark }: { side: 'left' | 'right'; disabled: boolean; onClick: () => void; dark: boolean }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={onClick}
      aria-label={side === 'left' ? 'Previous page' : 'Next page'}
      className={cn(
        'fixed top-1/2 z-10 flex h-16 w-10 -translate-y-1/2 items-center justify-center rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-0',
        side === 'left' ? 'left-1' : 'right-1',
        dark ? 'text-white/40 hover:bg-white/10' : 'text-[#9DB0BA] hover:bg-black/5',
      )}
    >
      <Icon className="size-7" aria-hidden />
    </button>
  )
}
