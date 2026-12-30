// The marks on the sentence being read. They are highlights, which color text without changing the page, so its own
// clicks, links and selections go on as before. Their colors are in static/reading.css.
import type { Run } from "../protocol"
import { rangeOf, withoutSpace, type Piece } from "./text"
import { isShown, linesInView, scrollTo, type View } from "./view"

/** A run of a sentence, and a piece of the page's text that holds some of it. */
type Spot = { run: Run; piece: Piece }

/** Both lists are in the order of the page. */
function spotsOf(pieces: Piece[], runs: Run[]): Spot[] {
  let first = 0
  return runs.flatMap((run) => {
    while (first < pieces.length && pieces[first]!.to <= run.from) first += 1
    const spots: Spot[] = []
    for (let i = first; i < pieces.length && pieces[i]!.from < run.to; i++)
      spots.push({ run, piece: pieces[i]! })
    return spots
  })
}

export function createMarks(view: View) {
  const readingMark = new view.Highlight()
  const nextMark = new view.Highlight()
  view.CSS.highlights.set("chibi-mimi-reading", readingMark)
  view.CSS.highlights.set("chibi-mimi-next", nextMark)
  let spots: Spot[] = []
  let reading: number | null = null
  let marked: Range[] = []

  /** The parts of the sentence that show on the page now. */
  const rangesOf = (index: number): Range[] =>
    spots
      .filter(
        ({ run, piece: { node, data } }) =>
          run.index === index &&
          node.data === data &&
          node.isConnected &&
          isShown(view, node.parentElement!)
      )
      .map(({ run, piece }) => rangeOf(view.document, piece, run))
      .filter((range) => range.getClientRects().length > 0)

  const clear = () => {
    readingMark.clear()
    nextMark.clear()
  }

  /**
   * Marks the sentence being read. For one that does not show, the mark stays on the last one before it that does, and
   * when there is none, a weaker mark shows where the reading will come to.
   */
  const mark = (index: number) => {
    const last = spots.reduce((max, { run }) => Math.max(max, run.index), -1)
    let at = Math.min(index, last)
    while (at >= 0 && rangesOf(at).length === 0) at -= 1
    const isAhead = at < 0
    if (isAhead) for (at = index + 1; at < last && rangesOf(at).length === 0;) at += 1
    const ranges = rangesOf(at)
    const wasInView = index !== reading && linesInView(view, marked).includes(true)
    clear()
    for (const range of ranges) (isAhead ? nextMark : readingMark).add(range)
    // Someone who has scrolled to another place is left there.
    if (wasInView && linesInView(view, ranges).includes(false)) scrollTo(view, ranges[0]!)
    reading = index
    marked = ranges
  }

  return {
    mark,
    clear,
    /**
     * Where the sentences in these pieces are is known from now on. Those located before stay where they are, and those
     * from the number `at` on make room for the `count` new ones.
     */
    locate(pieces: Piece[], { runs, at, count }: { runs: Run[]; at: number; count: number }) {
      spots = spots.map(({ run, piece }) => ({
        run: run.index < at ? run : { ...run, index: run.index + count },
        piece
      }))
      spots.push(...spotsOf(pieces, runs))
      if (reading !== null) mark(reading)
    },
    /** Where the located sentences are in the page's text as it is now, in the order of the page. */
    placesIn(pieces: Piece[]): Run[] {
      const own = new Map<Text, Spot[]>()
      for (const spot of spots) {
        const others = own.get(spot.piece.node)
        if (others) others.push(spot)
        else own.set(spot.piece.node, [spot])
      }
      return pieces.flatMap(({ node, data, from }) =>
        (own.get(node) ?? [])
          .filter(({ piece }) => piece.data === data)
          .map(({ run, piece }) => ({
            from: from + Math.max(run.from, piece.from) - piece.from,
            to: from + Math.min(run.to, piece.to) - piece.from,
            index: run.index
          }))
      )
    },
    /** The sentence that this character of the page belongs to. */
    sentenceAt: ({ node, offset }: { node: Node; offset: number }) =>
      spots.find(({ run, piece }) => {
        if (piece.node !== node || piece.node.data !== piece.data) return false
        const position = piece.from + withoutSpace(piece.data.slice(0, offset)).length
        return run.from <= position && position < run.to
      })?.run.index
  }
}
