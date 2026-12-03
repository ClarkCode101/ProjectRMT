import { cleanQuote, growToSentences } from '@/lib/studyRoom/cards'

/**
 * A selection in the page's text layer, grown to whole sentences (see growToSentences), with its boxes on screen.
 * The text layer is made of many small pieces of text (one per run in the PDF); they are read as one text,
 * with a space between pieces, then the grown ends are found again in the pieces. null if it can't be worked out.
 */
export function wholeSentences(layer: HTMLElement, range: Range, selected: string): { text: string; boxes: DOMRect[] } | null {
  const nodes: { node: Text; from: number }[] = []
  let text = ''
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const node = n as Text
    if (!node.data) continue
    if (text) text += ' '
    nodes.push({ node, from: text.length })
    text += node.data
  }
  if (nodes.length === 0) return null

  // A point in the DOM → its place in `text`.
  const offsetOf = (container: Node, offset: number): number | null => {
    if (container.nodeType === Node.TEXT_NODE) {
      const hit = nodes.find((x) => x.node === container)
      return hit ? hit.from + offset : null
    }
    // An element: the first text after the point (or the end of the last one before it).
    const after = container.childNodes[offset]
    const inside = after ? nodes.find((x) => after === x.node || after.contains(x.node)) : undefined
    if (inside) return inside.from
    const before = [...nodes].reverse().find((x) => container.contains(x.node))
    return before ? before.from + before.node.data.length : null
  }
  let start = layer.contains(range.startContainer) ? offsetOf(range.startContainer, range.startOffset) : null
  let end = layer.contains(range.endContainer) ? offsetOf(range.endContainer, range.endOffset) : null
  // The page's text was drawn again after she selected (the iPad turned, the window changed size): the old
  // pieces are gone. Find what she selected in the new text instead, ignoring spaces and line breaks.
  if (start === null || end === null || end <= start) {
    const found = findIgnoringSpaces(text, selected)
    if (!found) return null
    ;[start, end] = found
  }

  const grown = growToSentences(text, start, end)
  // A place in `text` → a point in the DOM (a space between pieces snaps to the piece after it).
  const pointAt = (pos: number, isEnd: boolean): [Text, number] => {
    for (let i = 0; i < nodes.length; i++) {
      const { node, from } = nodes[i]
      if (pos >= from && pos <= from + node.data.length) return [node, pos - from]
      if (pos < from) return isEnd && i > 0 ? [nodes[i - 1].node, nodes[i - 1].node.data.length] : [node, 0]
    }
    const last = nodes[nodes.length - 1]
    return [last.node, last.node.data.length]
  }
  const out = document.createRange()
  out.setStart(...pointAt(grown.start, false))
  out.setEnd(...pointAt(grown.end, true))
  return { text: cleanQuote(text.slice(grown.start, grown.end)), boxes: [...out.getClientRects()] }
}

/** Where `needle` is in `text` when spaces and line breaks are left out of both: [start, end) in `text`. */
function findIgnoringSpaces(text: string, needle: string): [number, number] | null {
  const flatNeedle = needle.replace(/\s+/g, '')
  if (!flatNeedle) return null
  const at: number[] = [] // the place in `text` of each letter of the flat text
  let flat = ''
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue
    flat += text[i]
    at.push(i)
  }
  const i = flat.indexOf(flatNeedle)
  if (i === -1) return null
  return [at[i], at[i + flatNeedle.length - 1] + 1]
}

/**
 * Selects the first line of body text on the page, so "Make a card" shows up for her to try (the real thing, once).
 * A line of 25+ characters with small letters: titles and running headers are usually all capitals.
 */
export function selectFirstLine(layer: HTMLElement | null): boolean {
  const lines = [...(layer?.querySelectorAll<HTMLElement>('span:not(.markedContent)') ?? [])]
  const line = lines.find((s) => (s.textContent ?? '').trim().length >= 25 && /[a-z]/.test(s.textContent ?? '')) ?? lines.find((s) => (s.textContent ?? '').trim().length >= 25)
  const selection = window.getSelection()
  if (!line || !selection) return false
  const range = document.createRange()
  range.selectNodeContents(line)
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}
