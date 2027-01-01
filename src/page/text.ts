// The text of the article's page as the reading counts it: without white space, and by position from its start.
import type { Run } from "../protocol"

/** Elements whose text the page and the parsed copy of its HTML hold differently, or that never shows. */
export const uncountedText = "script, style, noscript"

/** The extraction takes no shorter article: `minimumArticleBodyLength` in vendor/atodekiku's articleImport.ts. */
export const minimumLength = 40

export const withoutSpace = (text: string) => text.replace(/\s/g, "")

/** A piece of the page's text, as it was when the page was sent, and the positions from `from` up to `to` that it holds. */
export type Piece = { node: Text; data: string; from: number; to: number }

export function readText(page: Document): { text: string; pieces: Piece[] } {
  const pieces: Piece[] = []
  let text = ""
  const walker = page.createTreeWalker(page.documentElement, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (node.parentElement?.closest(uncountedText)) continue
    const from = text.length
    text += withoutSpace(node.data)
    if (text.length > from) pieces.push({ node, data: node.data, from, to: text.length })
  }
  return { text, pieces }
}

/** Whether the point is on this character, or in the space between its line and the next. */
function isOn(page: Document, node: Node, offset: number, x: number, y: number) {
  if (offset < 0 || offset >= node.nodeValue!.length) return false
  const character = page.createRange()
  character.setStart(node, offset)
  character.setEnd(node, offset + 1)
  return [...character.getClientRects()].some(
    (box) =>
      x >= box.left &&
      x <= box.right &&
      y >= box.top - box.height / 2 &&
      y <= box.bottom + box.height / 2
  )
}

/** The character that the click was on, or null when it was not on text. */
export function characterAt(
  page: Document,
  { target, clientX, clientY }: MouseEvent
): { node: Node; offset: number } | null {
  const caret = page.caretRangeFromPoint(clientX, clientY)
  if (!caret || !(target as Element).contains(caret.startContainer)) return null
  const node = caret.startContainer
  if (node.nodeType !== Node.TEXT_NODE) return null
  // The caret goes to the nearer edge of a character, so the character clicked is on either side of it.
  const offset = [caret.startOffset, caret.startOffset - 1].find((it) =>
    isOn(page, node, it, clientX, clientY)
  )
  return offset === undefined ? null : { node, offset }
}

/** Where in the string its character number `count` is, not counting white space. */
function offsetOf(data: string, count: number) {
  let offset = 0
  for (let left = count; /\s/.test(data[offset]!) || left-- > 0;) offset += 1
  return offset
}

/** The part of the piece that belongs to the run. */
export function rangeOf(page: Document, { node, data, from, to }: Piece, run: Run): Range {
  const range = page.createRange()
  // With the white space next to a link or bold text in the sentence, so that the band has no gaps there.
  range.setStart(node, run.from < from ? 0 : offsetOf(data, run.from - from))
  range.setEnd(node, run.to > to ? data.length : offsetOf(data, run.to - from - 1) + 1)
  return range
}
