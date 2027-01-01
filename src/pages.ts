// The article of a page to which more pages may have been joined, by an extension or by the site itself.
//
// Readability takes one part of a page for the article. When whole pages stand below each other, that is one of them, and
// the others are lost. So the joined pages are found first, and if the extraction does not reach all of them, each is
// extracted on its own, in the page's own surroundings, as the site would have shown it.
import { extractArticle } from "./article"
import { continues, kindOf } from "./continues"
import { locateIn, locateSentences, markPage, parseHtml, startBelow, startIn } from "./locate"
import { minimumLength, uncountedText, withoutSpace } from "./page/text"
import type { GrownPage, Page, Run, Span } from "./protocol"
import { toLines } from "./speech"

export type Reading = {
  title: string
  sentences: string[]
  /** The lines that the sentences are from, without white space, to know them again on the next page. */
  lines: string[]
  /**
   * Where the sentences are, and whether the page is `clickable`: most of the body was found, and not only the title.
   * Separate, because the first sentence need not wait for it.
   */
  locate: () => { runs: Run[]; clickable: boolean }
}

/**
 * The bar above a joined page. AutoPagerize (swdyh/autopagerize), its rewrite (tophf/autopagerize) and uAutoPagerize
 * 0.4.18 all give it this class.
 */
const barSelector = ".autopagerize_page_info"

export function readPage(page: Page): Reading {
  const copy = splitPages(parseHtml(page.html))
  // Only joined pages are marked here. The first sentence of a single page would wait for it.
  const joined = copy && readJoined(page, copy, markPage(page))
  if (!joined?.lines.length) {
    const article = extractArticle({ html: page.html, sourceUrl: page.url })
    const lines = toLines(article)
    const sentences = lines.flat()
    return {
      title: article.title,
      sentences,
      lines: lines.map(keyOf),
      locate: () => located(article.title, sentences, locateSentences(page, sentences))
    }
  }
  const { title } = joined
  const { runs, ...read } = numbered(withoutRepeats(joined, new Set()))
  return { title, ...read, locate: () => located(title, read.sentences, runs) }
}

const titleLines = (title: string) => toLines({ title, body: "" })

function located(title: string, sentences: string[], runs: Run[]) {
  const first = titleLines(title).flat().length
  const found = new Set(runs.map(({ index }) => index).filter((index) => index >= first)).size
  return { runs, clickable: found > (sentences.length - first) / 2 }
}

/**
 * What the text that was added to the page says and the lines read before do not, and the number of the sentence that it
 * comes `after`.
 */
export function readAdded(page: GrownPage, read: { title: string; lines: Set<string> }) {
  const copy = splitPages(parseHtml(page.html))
  const marked = markPage(page)
  const joined = copy && readJoined(page, copy, marked, page.added)
  const { lines, shown, starts } = joined ?? {
    lines: marked ? readContinued(page, marked, read) : [],
    shown: [],
    starts: []
  }
  const isNew = starts.map((start) => overlaps(page.added, { from: start, to: start + 1 }))
  const isNext = continues(page, marked)
  const added = lines.filter(({ runs, page: number }) => {
    if (!runs.length) return isNew[number]
    const own = runs.find((run) => overlaps(page.added, run))
    return own && (isNew[number] || isNext(own.from))
  })
  const result = numbered(withoutRepeats({ title: read.title, lines: added, shown }, read.lines))
  const from = result.runs[0]?.from ?? Infinity
  const above = page.read.filter((run) => run.from < from)
  return { ...result, after: above.reduce((max, { index }) => Math.max(max, index), -1) }
}

/**
 * A line of the article: its sentences, where they are, numbered from 0, and which of the joined pages it is on. What
 * stands below the last page has the number after it.
 */
type Line = { sentences: string[]; runs: Run[]; page: number; isTitle: boolean }

/** The lines of joined pages, and for each page what its elements say, whether that is read or not, and its start. */
type Joined = { title: string; lines: Line[]; shown: Set<string>[]; starts: number[] }

const keyOf = (sentences: string[]) => withoutSpace(sentences.join(""))

const overlaps = (spans: Span[], { from, to }: Span) =>
  spans.some((span) => span.from < to && from < span.to)

function numbered(lines: Line[]) {
  const sentences: string[] = []
  const runs: Run[] = []
  for (const line of lines) {
    for (const run of line.runs) runs.push({ ...run, index: sentences.length + run.index })
    sentences.push(...line.sentences)
  }
  return { sentences, runs, lines: lines.map((line) => keyOf(line.sentences)) }
}

/** What is left of a page's title or its links to the other pages without the words. */
const pageNumber =
  /^(?:[\d/／|｜()（）[\]【】<>＜＞«»・.\-–—:：]|ページ|頁|page|第|目|前へ?|次へ?|の|全)*$/i

/** Leaves out what an earlier page shows too, and the title and page numbers that each page brings again. */
function withoutRepeats(
  { title, lines, shown }: Omit<Joined, "starts">,
  read: Set<string>
): Line[] {
  return lines.filter((line) => {
    const key = keyOf(line.sentences)
    if (read.has(key) || shown.slice(0, line.page).some((texts) => texts.has(key))) return false
    const isLater = line.page > 0 || read.size > 0
    return !isLater || !pageNumber.test(key.replace(withoutSpace(title), ""))
  })
}

/** The article in the HTML by line, or nothing when it has none. `marked` is the same HTML with its positions. */
function readLines(html: string, marked: string | undefined, page: Page) {
  let article: ReturnType<typeof extractArticle>
  try {
    article = extractArticle({ html, sourceUrl: page.url })
  } catch {
    return { title: "", lines: [] }
  }
  const titleCount = titleLines(article.title).length
  const lines = toLines(article).map((sentences, i): Line => ({
    sentences,
    runs: [],
    page: 0,
    isTitle: i < titleCount
  }))
  const owners = lines.flatMap((line) => line.sentences.map((_, index) => ({ line, index })))
  const runs = marked
    ? locateIn(
        marked,
        page,
        lines.flatMap(({ sentences }) => sentences)
      )
    : []
  for (const run of runs) {
    const { line, index } = owners[run.index]!
    line.runs.push({ ...run, index })
  }
  return { title: article.title, lines }
}

/** The article when the site itself put more of it under what it showed: no part of the page is a page of its own. */
function readContinued(
  page: GrownPage,
  marked: Document,
  { title, lines: known }: { title: string; lines: Set<string> }
) {
  const { lines } = readLines(page.html, marked.documentElement.outerHTML, page)
  // Text that makes Readability choose another part of the page is not more of this article.
  if (!lines.some((line) => !line.isTitle && known.has(keyOf(line.sentences)))) return []
  // A site can also put its next article there. That has a title of its own.
  const isNext = (heading: Element) => {
    const from = startIn(heading)
    const words = withoutSpace(heading.textContent)
    return (
      from !== undefined &&
      overlaps(page.added, { from, to: from + 1 }) &&
      !words.includes(withoutSpace(title))
    )
  }
  const next = [...marked.querySelectorAll("h1")].find(isNext)
  const end = next ? startIn(next)! : Infinity
  return lines.filter(({ runs }) => runs.every(({ from }) => from < end))
}

/**
 * The articles of all the pages joined in this one, in order, or null when there is only one page. `copy` is the page
 * split, and `marked` the whole page with its positions. With `added`, those of the pages that hold some of that text
 * are enough.
 */
function readJoined(
  page: Page,
  copy: Split,
  marked: Document | null,
  added?: Span[]
): Joined | null {
  const places = marked && splitPages(marked)
  const count = copy.pages.length
  const starts = places?.pages.map(({ start }) => start) ?? []
  const bounds = [...starts, places?.below ?? Infinity]
  /** Gives each line the number of the page that it is on; one that was not located is with the line before. */
  const placed = (lines: Line[], first: number) => {
    let last = first
    return lines.map((line) => {
      const [run] = line.runs
      if (run)
        last = Math.max(
          0,
          bounds.findLastIndex((start) => start <= run.from)
        )
      return { ...line, page: last }
    })
  }

  const read = readLines(copy.html, places?.html, page)
  const whole = placed(read.lines, 0)
  const firstAlone =
    !added && whole.some((line) => line.page === count)
      ? readLines(copy.first, undefined, page).lines
      : []
  const lines = withoutRest(whole, count, firstAlone)
  const shown = copy.pages.map(({ texts }) => texts)
  if (reachesAll(lines, count)) return { title: read.title, lines, shown, starts }
  const { repeats } = places ?? copy
  if (repeats && !holdsArticle(repeats, lines)) return null

  const alone = copy.pages.flatMap(({ html, hasTitle }, i) => {
    const span = { from: starts[i] ?? 0, to: bounds[i + 1] ?? Infinity }
    if (added && !overlaps(added, span)) return []
    const own = readLines(html, places?.pages[i]?.html, page)
    return { title: own.title, lines: placed(own.lines, i), page: i, hasTitle }
  })
  const below = lines.filter((line) => line.page === count)
  return { ...inOrder(alone, below), shown, starts }
}

/**
 * The lines without those below the last of the `count` pages that are no part of the article. What Readability takes for
 * a part of it changes with its length. Below the last page, it is what was read below the first one when that stood
 * alone: `firstAlone`.
 */
function withoutRest(lines: Line[], count: number, firstAlone: Line[]): Line[] {
  const known = new Set(firstAlone.map((line) => keyOf(line.sentences)))
  return lines.filter((line) => line.page < count || known.has(keyOf(line.sentences)))
}

/** Whether the page extracted as a whole gave text of each of the `count` pages. */
function reachesAll(lines: Line[], count: number): boolean {
  const reached = new Set(
    lines.filter((line) => line.runs[0] && !line.isTitle).map((line) => line.page)
  )
  return Array.from({ length: count }).every((_, i) => reached.has(i))
}

/**
 * Whether the elements that come again are pages. Comments or cards can carry one id by mistake. They are pages only if
 * they are where the article is.
 */
function holdsArticle(repeats: Span, lines: Line[]): boolean {
  const body = lines.filter((line) => !line.isTitle && line.runs[0])
  const inside = body.filter((line) => overlaps([repeats], line.runs[0]!))
  return inside.length > body.length / 2
}

/** What was extracted from one page `alone`, and whether that page has a heading. */
type Alone = { title: string; lines: Line[]; page: number; hasTitle: boolean }

/** The article put together from its pages and what stands `below` the last one. */
function inOrder(alone: Alone[], below: Line[]): { title: string; lines: Line[] } {
  const lines = alone.flatMap(({ lines: own, page, hasTitle }) =>
    // Without a heading, the title is the browser tab's. What is around the pages would come again with each of them.
    own.filter((line) => line.page === page && (page === 0 || hasTitle || !line.isTitle))
  )
  return { title: alone.find(({ title }) => title)?.title ?? "", lines: [...lines, ...below] }
}

type Split = NonNullable<ReturnType<typeof splitPages>>

/**
 * The HTML of the document without the bars, that with only the `first` page, and that with each of its joined pages
 * alone. If the document is marked, also where the text of each page and the text `below` the last one start. `repeats`
 * is where the pages are when only their likeness says that they are pages. Null when nothing was joined to it. The
 * document is left as it was.
 */
function splitPages(page: Document) {
  const bars = barsIn(page)
  const again = bars.length ? [] : repeatsIn(page)
  const starts = bars.length ? bars : again.slice(1)
  const parent = starts[0]?.parentElement
  if (!parent) return null
  const nodes: ChildNode[][] = [[]]
  for (const node of parent.childNodes) {
    if (starts.includes(node as Element)) nodes.push([])
    if (!bars.includes(node as Element)) nodes.at(-1)!.push(node)
  }
  // What follows the last page is around the article: it stood below the first page before another was joined.
  const kinds = nodes[0]!.filter(isElement).filter(hasText).map(kindOf)
  const last = nodes.pop()!
  const end = last.findLastIndex((node) => isElement(node) && kinds.includes(kindOf(node))) + 1
  nodes.push(last.slice(0, end || last.length))
  const lowest = nodes.at(-1)!.findLast(isElement)
  const below = lowest && startBelow(lowest)
  const all = [...parent.childNodes]
  const show = (shown: ChildNode[]) => {
    parent.replaceChildren(...shown)
    const html = page.documentElement.outerHTML
    const hasTitle = page.querySelector("h1") !== null
    parent.replaceChildren(...all)
    return { html, hasTitle }
  }
  const pages = nodes.map((own) => ({
    ...show(own),
    texts: new Set(own.filter(isElement).flatMap(textsIn)),
    start: Math.min(...own.map((node) => (isElement(node) ? startIn(node) : null) ?? Infinity))
  }))
  const repeats = again[0] && {
    from: startIn(again[0]) ?? 0,
    to: startIn(again.at(-1)!, "last") ?? 0
  }
  const around = last.slice(end || last.length)
  return {
    first: show([...nodes[0]!, ...around]).html,
    html: show([...nodes.flat(), ...around]).html,
    pages,
    below,
    repeats
  }
}

const isElement = (node: Node): node is Element => node.nodeType === Node.ELEMENT_NODE

const hasText = (element: Element) =>
  !element.matches(uncountedText) && withoutSpace(element.textContent) !== ""

const textsIn = (element: Element) =>
  [element, ...element.querySelectorAll("*")].map((it) => withoutSpace(it.textContent))

/** The bars between joined pages, each with the table row or the like that was made for it alone. */
function barsIn(page: Document): Element[] {
  const bars = [...page.querySelectorAll(barSelector)]
  let [first] = bars
  if (!first) return []
  while (first.parentElement !== page.body && first.parentElement?.childElementCount === 1)
    first = first.parentElement
  const parent = first.parentElement
  return bars.flatMap((bar) => {
    let it: Element | null = bar
    while (it && it.parentElement !== parent) it = it.parentElement
    return it ?? []
  })
}

/**
 * The elements that are the same part of a page again and again: next to each other, of the same kind, and with the same
 * id or the same title in them.
 */
function repeatsIn(page: Document): Element[] {
  const titles = new Map<Element, string>()
  for (const heading of page.body.querySelectorAll("h1")) {
    const title = withoutSpace(heading.textContent)
    let it = title ? heading.parentElement : null
    for (; it && it !== page.body && !titles.has(it); it = it.parentElement) titles.set(it, title)
  }
  // Shorter text is no page.
  const isLong = (it: Element) => withoutSpace(it.textContent).length >= minimumLength
  // A group can hold elements that share nothing: the `id` of a <form> with a control named "id" is that control, and the
  // keys of all such forms are the same.
  const isAgain = (it: Element, first: Element) =>
    it !== first &&
    kindOf(it) === kindOf(first) &&
    ((it.id !== "" && it.id === first.id) ||
      (titles.has(it) && titles.get(it) === titles.get(first))) &&
    isLong(it)
  // By what they share, so that a page with thousands of ids is gone through once.
  const groups = new Map<string, Element[]>()
  for (const it of [...page.body.querySelectorAll("[id]"), ...titles.keys()]) {
    for (const key of [it.id && `id ${it.id}`, titles.has(it) && `title ${titles.get(it)}`]) {
      if (!key) continue
      const group = groups.get(key)
      if (group) group.push(it)
      else groups.set(key, [it])
    }
  }
  for (const group of groups.values()) {
    for (const first of group) {
      const again = group.filter(
        (it) => it.parentElement === first.parentElement && isAgain(it, first)
      )
      if (again.length && isLong(first)) return [first, ...again]
    }
  }
  return []
}
