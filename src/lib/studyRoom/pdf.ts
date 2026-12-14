// Opening a PDF in the browser for the Study Room (pdf.js, already used by the question upload).
// The library is big, so it is downloaded only when a PDF is opened.
import { appendEndOfContent } from './tidySelection'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { chaptersFromHeadings, hasChapters, PAGE_LINES, partsFor, type OutlineEntry, type PageLines, type Part } from './progress'

export class UnreadablePdfError extends Error {}

let libPromise: Promise<typeof import('pdfjs-dist')> | null = null

function loadPdfjs() {
  libPromise ??= (async () => {
    const pdfjs = await import('pdfjs-dist')
    const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    return pdfjs
  })()
  libPromise.catch(() => {
    libPromise = null // e.g. offline on the first try: try again next time
  })
  return libPromise
}

/** Opens a PDF from its bytes. Throws UnreadablePdfError for a damaged or password-protected file. */
export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs()
  // pdf.js takes over the buffer it is given, so it gets a copy and the caller's bytes stay usable.
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) })
  try {
    return await task.promise
  } catch {
    throw new UnreadablePdfError('This PDF couldn’t be opened. It may be damaged or password-protected.')
  }
}

/**
 * The PDF's id, the same on every device for the same file (pdf.js reads it from the file).
 * Some PDFs have none; then one is made from the file's size and first bytes.
 */
export async function pdfFingerprint(pdf: PDFDocumentProxy, data: ArrayBuffer): Promise<string> {
  const own = pdf.fingerprints.find((f): f is string => typeof f === 'string' && f.length > 0)
  if (own) return own
  const head = new Uint8Array(data.slice(0, 65536))
  const digest = await crypto.subtle.digest('SHA-256', head)
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `sha256-${data.byteLength}-${hex.slice(0, 40)}`
}

/** The top-level bookmarks with the page each one points to (1-based). Bookmarks that can't be resolved are left out. */
export async function readOutline(pdf: PDFDocumentProxy): Promise<OutlineEntry[]> {
  let outline: Awaited<ReturnType<PDFDocumentProxy['getOutline']>> | null
  try {
    outline = await pdf.getOutline()
  } catch {
    return []
  }
  if (!outline) return []
  const entries: OutlineEntry[] = []
  for (const item of outline) {
    const page = await destinationPage(pdf, item.dest)
    if (page !== null) entries.push({ title: item.title ?? '', page })
  }
  return entries
}

async function destinationPage(pdf: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | null> {
  try {
    const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
    if (!Array.isArray(explicit) || explicit.length === 0) return null
    const target = explicit[0]
    if (typeof target === 'number') return target + 1 // some PDFs give the page index itself
    if (target && typeof target === 'object') return (await pdf.getPageIndex(target as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1
    return null
  } catch {
    return null
  }
}

/** Where the chapters came from: the PDF's bookmarks, headings in its text, or nothing (then every 10 pages). */
export type PartsSource = 'bookmarks' | 'headings' | 'none'

/** Everything the Study Room needs from a PDF she picked: its id, pages, parts (and where they came from) and cover. */
export type InspectedPdf = { data: ArrayBuffer; fingerprint: string; pageCount: number; parts: Part[]; source: PartsSource; cover: string | null; name: string }

/** Biggest PDF the Study Room takes (an iPad can struggle with more). */
export const MAX_PDF_BYTES = 300 * 1024 * 1024

/** Biggest PDF whose pages are searched for "CHAPTER" headings (it takes a few seconds per 100 pages on an iPad). */
const MAX_HEADING_SCAN_PAGES = 1500

/** A page's lines of text, top to bottom (a new line where the text moves down), up to PAGE_LINES. */
async function pageLines(pdf: PDFDocumentProxy, pageNumber: number): Promise<string[]> {
  const page = await pdf.getPage(pageNumber)
  try {
    const content = await page.getTextContent()
    const lines: string[] = []
    let line = ''
    let lastY: number | null = null
    for (const item of content.items) {
      if (!('str' in item)) continue
      const y = item.transform[5]
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        if (line.trim()) lines.push(line)
        line = ''
        if (lines.length >= PAGE_LINES) break
      }
      line += item.str
      lastY = y
    }
    if (line.trim() && lines.length < PAGE_LINES) lines.push(line)
    return lines
  } finally {
    page.cleanup()
  }
}

/** Looks through every page's top lines for chapter headings (PDFs without bookmarks). `onProgress(done, total)`. */
async function findChapterHeadings(pdf: PDFDocumentProxy, onProgress?: (done: number, total: number) => void): Promise<OutlineEntry[]> {
  if (pdf.numPages > MAX_HEADING_SCAN_PAGES) return []
  const pages: PageLines[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    try {
      pages.push({ page: n, lines: await pageLines(pdf, n) })
    } catch {
      // a page that can't be read is skipped
    }
    if (n % 10 === 0 || n === pdf.numPages) onProgress?.(n, pdf.numPages)
  }
  return chaptersFromHeadings(pages)
}

/**
 * Reads a picked file: checks it's a PDF, then its fingerprint, chapters and cover.
 * Chapters: the PDF's bookmarks; if it has none, "CHAPTER 1" headings in its text; if none, every 10 pages.
 */
export async function inspectPdf(file: File, onProgress?: (done: number, total: number) => void, options: { findParts?: boolean } = {}): Promise<InspectedPdf> {
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') throw new UnreadablePdfError('Only PDF files can be added.')
  if (file.size > MAX_PDF_BYTES) throw new UnreadablePdfError('This PDF is over 300 MB, too big for the iPad to open smoothly. Try splitting it into smaller files.')
  const data = await file.arrayBuffer()
  const pdf = await openPdf(data)
  try {
    const fingerprint = await pdfFingerprint(pdf, data)
    // Only checking it's the same file (adding it again on another device): its parts are already on her account.
    if (options.findParts === false) return { data, fingerprint, pageCount: pdf.numPages, parts: [], source: 'none', cover: await renderCover(pdf), name: file.name }
    let source: PartsSource = 'bookmarks'
    let outline = await readOutline(pdf)
    if (outline.length < 2) {
      source = 'headings'
      outline = await findChapterHeadings(pdf, onProgress)
    }
    const parts = partsFor(pdf.numPages, outline)
    if (!hasChapters(parts)) source = 'none'
    const cover = await renderCover(pdf)
    const name = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 200) || 'My PDF'
    return { data, fingerprint, pageCount: pdf.numPages, parts, source, cover, name }
  } finally {
    void pdf.loadingTask.destroy()
  }
}

/** A small picture of page 1 (the "cover" on the shelf), as a JPEG data URL. null if it can't be drawn. */
export function renderCover(pdf: PDFDocumentProxy, width = 180): Promise<string | null> {
  return renderPagePicture(pdf, 1, width)
}

/**
 * A small picture of one page, `width` pixels wide, as a JPEG data URL (the cover, and the Study Room's
 * page pictures for a short PDF). null if it can't be drawn.
 */
export async function renderPagePicture(pdf: PDFDocumentProxy, pageNumber: number, width: number): Promise<string | null> {
  try {
    const page = await pdf.getPage(pageNumber)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: width / base.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport }).promise
    const url = canvas.toDataURL('image/jpeg', 0.72)
    canvas.width = 0 // frees the memory right away (iPad Safari is strict about canvas memory)
    return url
  } catch {
    return null
  }
}

/**
 * Draws one page into `canvas`, as wide as `cssWidth`, sharp on the screen (capped at 2x to save iPad memory).
 * Returns the render task so a page turn can cancel a render still running.
 */
export async function renderPage(pdf: PDFDocumentProxy, pageNumber: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<{ task: RenderTask; cssHeight: number }> {
  const page = await pdf.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const scale = cssWidth / base.width
  const viewport = page.getViewport({ scale: scale * ratio })
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${Math.round(base.height * scale)}px`
  return { task: page.render({ canvas, viewport }), cssHeight: Math.round(base.height * scale) }
}

/**
 * The invisible text over a page, so she can select a sentence (Make a card). `container` gets the
 * "textLayer" class (index.css). hasText = false for a scanned page (a picture): nothing to select there.
 * Returns a cancel for a quick page turn.
 */
export async function renderTextLayer(pdf: PDFDocumentProxy, pageNumber: number, container: HTMLDivElement, cssWidth: number): Promise<{ hasText: boolean; cancel: () => void }> {
  const pdfjs = await loadPdfjs()
  const page = await pdf.getPage(pageNumber)
  const scale = cssWidth / page.getViewport({ scale: 1 }).width
  const viewport = page.getViewport({ scale })
  const content = await page.getTextContent()
  const hasText = content.items.some((item) => 'str' in item && item.str.trim() !== '')
  container.replaceChildren()
  container.style.setProperty('--scale-factor', String(scale))
  const layer = new pdfjs.TextLayer({ textContentSource: content, container, viewport })
  await layer.render()
  appendEndOfContent(container)
  return { hasText, cancel: () => layer.cancel() }
}

/** A page's size in the PDF (points), to fit the whole page on screen ("Whole page"). */
export async function pageSize(pdf: PDFDocumentProxy, pageNumber: number): Promise<{ width: number; height: number }> {
  const viewport = (await pdf.getPage(pageNumber)).getViewport({ scale: 1 })
  return { width: viewport.width, height: viewport.height }
}
