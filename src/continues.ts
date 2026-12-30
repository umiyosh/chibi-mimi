// Whether text that a site itself put into the article's page goes on where the article stopped.
//
// Below the last sentence it does. Above it, the text can be the next paragraphs, put over the copyright line that ends
// the article, or an advertisement between two paragraphs. The next paragraphs follow others of their kind, and none of
// that kind that were read come after them.
import { elementAt, markPage, startIn } from "./locate"
import type { GrownPage } from "./protocol"

/** The same for the parts of a page that come again. Those without a class are told apart by id, but for its number. */
export function kindOf(element: Element): string {
  const { localName, id } = element
  const kind = element.getAttribute("class")?.trim()
  return kind ? `${localName}.${kind}` : `${localName}#${id.replace(/\d+/g, "")}`
}

/** The elements beside this one, on one side of it. */
function besides(element: Element, side: "previousElementSibling" | "nextElementSibling") {
  const found: Element[] = []
  for (let it = element[side]; it; it = it[side]) found.push(it)
  return found
}

/** Tells for a position in the added text whether what stands there continues the article. */
export function continues(page: GrownPage): (position: number) => boolean {
  const { read } = page
  const lengthOf = (runs: typeof read) => runs.reduce((sum, { from, to }) => sum + to - from, 0)
  const isRead = (element: Element) => {
    const from = startIn(element)
    const to = startIn(element, "last")!
    return from !== undefined && read.some((run) => run.from >= from && run.from <= to)
  }
  let marked: Document | null | undefined

  return (position) => {
    const after = read.filter(({ from }) => from > position)
    if (after.length === 0) return true
    if (lengthOf(after) > lengthOf(read) / 2) return false
    marked ??= markPage(page)
    let block = marked && elementAt(marked, position)
    if (!block) return false
    // All that was added there: the largest element that holds nothing of what was read.
    while (block.parentElement && !isRead(block.parentElement)) block = block.parentElement
    const isLike = (element: Element) => (it: Element) =>
      kindOf(it) === kindOf(element) && isRead(it)
    if (!besides(block, "previousElementSibling").some(isLike(block))) return false
    for (let it: Element | null = block; it; it = it.parentElement)
      if (besides(it, "nextElementSibling").some(isLike(it))) return false
    return true
  }
}
