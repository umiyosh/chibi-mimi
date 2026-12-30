// The text that comes to the article's page while it is read: the next page, put under the first one by an extension that
// joins pages or by the site itself.
import type { GrownPage, Run, Span } from "../protocol"
import { readText, type Piece } from "./text"

/** How long the page is left to finish what it is adding. */
const settleMs = 300
/** Less new text than this waits for more. An article is no shorter, and a clock or a counter is. */
const minimumLength = 40

const spansOf = (pieces: Piece[]) => {
  const spans: Span[] = []
  for (const { from, to } of pieces) {
    const last = spans.at(-1)
    if (last?.to === from) last.to = to
    else spans.push({ from, to })
  }
  return spans
}

/**
 * Sends the page again when text was added below the first sentence, one time after the other: `answered` says that the
 * player is done with the last one, the first being the start of the reading. Below the last sentence would miss the
 * next page: the article can end with a line that the next page is put above. `placesIn` tells where the sentences are.
 */
export function watchGrowth(
  page: Document,
  start: Piece[],
  placesIn: (pieces: Piece[]) => Run[],
  send: (grown: Pick<GrownPage, "text" | "added" | "read">) => void
) {
  const sent = new Set(start.map(({ node }) => node))
  let waiting: Piece[] | null = start
  let timer: ReturnType<typeof setTimeout> | undefined

  const look = () => {
    timer = undefined
    if (waiting) return
    const { text, pieces } = readText(page)
    const read = placesIn(pieces)
    const top = read[0]?.from ?? 0
    const added = pieces.filter(({ node, from }) => from >= top && !sent.has(node))
    if (added.reduce((sum, { from, to }) => sum + to - from, 0) < minimumLength) return
    for (const { node } of added) sent.add(node)
    waiting = added
    send({ text, added: spansOf(added), read })
  }
  const observer = new MutationObserver((changes) => {
    const hasText = changes.some(({ addedNodes }) =>
      [...addedNodes].some((node) => node.textContent?.trim())
    )
    if (hasText) timer ??= setTimeout(look, settleMs)
  })
  observer.observe(page.documentElement, { childList: true, subtree: true })

  return {
    /** The pieces of text that the player's answer is about. */
    answered(): Piece[] {
      const pieces = waiting ?? []
      waiting = null
      // What came in the meantime.
      timer ??= setTimeout(look, settleMs)
      return pieces
    },
    stop() {
      observer.disconnect()
      clearTimeout(timer)
    }
  }
}
