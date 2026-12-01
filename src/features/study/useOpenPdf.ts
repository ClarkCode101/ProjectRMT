import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useState } from 'react'
import { openPdf } from '@/lib/studyRoom/pdf'

/**
 * Opens a PDF from its bytes while `load` is given (for the page pictures in Split at a page), and frees it after.
 * `load` returns null when the file isn't on this device; then the PDF stays null and the pictures are left out.
 */
export function useOpenPdf(load: (() => Promise<ArrayBuffer | null>) | null, key: string): PDFDocumentProxy | null {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  useEffect(() => {
    if (!load) return
    let cancelled = false
    let opened: PDFDocumentProxy | null = null
    void (async () => {
      try {
        const data = await load()
        if (!data || cancelled) return
        opened = await openPdf(data)
        if (cancelled) void opened.loadingTask.destroy()
        else setPdf(opened)
      } catch {
        // no pictures; splitting still works with the page number
      }
    })()
    return () => {
      cancelled = true
      setPdf(null)
      if (opened) void opened.loadingTask.destroy()
    }
    // `load` changes on every render; the PDF is reopened only when `key` (which file) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load === null])
  return pdf
}
