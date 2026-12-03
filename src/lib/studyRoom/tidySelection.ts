// Keeps a drag-selection on the PDF's text from jumping to the end of the page.
// Over empty space (between lines, between two columns) the browser has no text under the finger/mouse, so it
// runs the selection to the end of the whole layer. pdf.js's own viewer fixes this with an "endOfContent" div
// (CSS in index.css) and this listener (ported from TextLayerBuilder in pdfjs-dist 6.5, web/pdf_viewer.mjs):
// while she selects, the div covers the empty space and sits right after where the selection ends.

const END_CLASS = 'endOfContent'

/** The div renderTextLayer appends after the text (one per page drawn). */
export function appendEndOfContent(layer: HTMLElement) {
  const end = document.createElement('div')
  end.className = END_CLASS
  layer.append(end)
}

/** Starts the fix for this text layer; returns the cleanup. */
export function keepSelectionTidy(layer: HTMLElement): () => void {
  const ac = new AbortController()
  const { signal } = ac
  const endDiv = () => layer.querySelector<HTMLElement>(`:scope .${END_CLASS}`)

  function reset() {
    const end = endDiv()
    if (end) {
      layer.append(end)
      end.style.userSelect = ''
    }
    layer.classList.remove('selecting')
  }

  let pointerDown = false
  document.addEventListener('pointerdown', () => (pointerDown = true), { signal })
  document.addEventListener('pointerup', () => {
    pointerDown = false
    reset()
  }, { signal })
  window.addEventListener('blur', () => {
    pointerDown = false
    reset()
  }, { signal })
  document.addEventListener('keyup', () => !pointerDown && reset(), { signal })

  // Firefox and Chromium 148+ handle the covering div alone; others (Safari on iPad, older Chrome/Edge) also
  // need it moved next to the end of the selection.
  let simpleBrowser: boolean | undefined
  let prevRange: Range | undefined

  document.addEventListener('selectionchange', () => {
    const selection = document.getSelection()
    if (!selection || selection.rangeCount === 0) return reset()
    const range = selection.getRangeAt(0)
    if ((range.collapsed && !pointerDown) || !range.intersectsNode(layer)) return reset()
    layer.classList.add('selecting')

    if (simpleBrowser === undefined) {
      simpleBrowser = getComputedStyle(layer).getPropertyValue('-moz-user-select') === 'none'
      if (!simpleBrowser) {
        const chromium = /\bChrome\/(\d+)\b/.exec(navigator.userAgent)?.[1]
        simpleBrowser = !!chromium && parseInt(chromium, 10) >= 148
      }
    }
    if (simpleBrowser) return

    // Which end is she moving? Put the div right after it (or before it, when she drags the start).
    const modifyStart =
      prevRange !== undefined &&
      (range.compareBoundaryPoints(Range.END_TO_END, prevRange) === 0 || range.compareBoundaryPoints(Range.START_TO_END, prevRange) === 0)
    let anchor: Node = modifyStart ? range.startContainer : range.endContainer
    if (anchor.nodeType === Node.TEXT_NODE && anchor.parentNode) anchor = anchor.parentNode
    if (!modifyStart && range.endOffset === 0) {
      do {
        while (!anchor.previousSibling && anchor.parentNode) anchor = anchor.parentNode
        if (!anchor.previousSibling) break
        anchor = anchor.previousSibling
      } while (!anchor.childNodes.length)
    }
    const end = endDiv()
    const parent = anchor.parentElement
    if (end && parent && layer.contains(parent) && anchor !== end) {
      end.style.userSelect = 'text'
      parent.insertBefore(end, modifyStart ? anchor : anchor.nextSibling)
    }
    prevRange = range.cloneRange()
  }, { signal })

  return () => ac.abort()
}
