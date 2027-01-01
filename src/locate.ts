// Where on the page each sentence is, so that a click on the page can be answered with a sentence.
//
// The words alone cannot tell: an advertisement or a sidebar may hold the same words as the article. So each element is
// marked with the positions of its text, the marked page goes through the same extraction, and only the text that comes
// out of it is matched with the sentences, in order.
import { Readability } from "@mozilla/readability"
import { getSpeakableChunkText } from "../vendor/atodekiku/src/entities/tts/text/ttsText"
import { arrangePage } from "./article"
import { type Piece, readText, withoutSpace } from "./page/text"
import type { Page, Run } from "./protocol"
import { splitLine } from "./speech"

const startsAttribute = "data-chibi-mimi-starts"

/** Where the element's own pieces of text start, in order; none when it is not marked. */
const startsOf = (element: Element): number[] =>
  element.getAttribute(startsAttribute)?.split(" ").map(Number) ?? []

/** Where the first, or the last, piece of text in the marked element starts, or undefined when it has none. */
export const startIn = (element: Element, which: "first" | "last" = "first"): number | undefined =>
  [element, ...element.querySelectorAll(`[${startsAttribute}]`)]
    .flatMap(startsOf)
    .sort((a, b) => a - b)
    .at(which === "first" ? 0 : -1)

/** The element of the marked page that holds the text at this position. */
export function elementAt(marked: Document, position: number): Element | null {
  let found: Element | null = null
  let nearest = -1
  for (const it of marked.querySelectorAll(`[${startsAttribute}]`)) {
    for (const start of startsOf(it)) {
      if (start > position || start <= nearest) continue
      nearest = start
      found = it
    }
  }
  return found
}

/** Where the text below the element starts, or undefined when there is none. */
export function startBelow(element: Element): number | undefined {
  const isBelow = (it: Element) =>
    element.compareDocumentPosition(it) === Node.DOCUMENT_POSITION_FOLLOWING
  const next = [...element.ownerDocument.querySelectorAll(`[${startsAttribute}]`)].find(isBelow)
  return next && startIn(next)
}

// From here to `readLines`, the code follows vendor/atodekiku's articleImport.ts, which returns the article as Markdown
// and so without its elements. Where it differs from that a sentence is not found, and a click on it does nothing. Each
// comment names what it follows, in articleImport.ts if no other file is named.

/** `minimumArticleBodyLength`. */
const charThreshold = 40

/** `readableBlockSelector`. */
const blockSelector = "h1,h2,h3,h4,h5,h6,p,ul,ol,li,pre,blockquote,figure,img,figcaption,table"

/**
 * What sets a block or a part of its text apart in the extraction's Markdown: `readableBlockToMarkdown` and
 * `inlineMarkdown`, and `tableToMarkdown` in articleImportTable.ts.
 */
const marks: Record<string, string> = {
  h1: "#",
  h2: "##",
  h3: "###",
  h4: "###",
  h5: "###",
  h6: "###",
  blockquote: ">",
  pre: "```",
  ul: "ul",
  ol: "ol",
  li: "li",
  table: "table",
  tr: "tr",
  td: "|",
  th: "|",
  strong: "**",
  b: "**",
  em: "*",
  i: "*",
  cite: "*",
  figcaption: "*",
  code: "`"
}

/**
 * The same for two blocks if the extraction's Markdown is, and empty if it leaves the block out: the functions that
 * `marks` follows, and `imageToMarkdown`.
 */
function markdownOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue!
  const element = node as Element
  if (node.nodeName === "BR") return " "
  if (node.nodeName === "IMG") {
    const source = ["src", "data-src", "data-original", "srcset"]
      .map((name) => element.getAttribute(name))
      .find(Boolean)
    return source && !/^(data|blob):/.test(source)
      ? `![${element.getAttribute("alt") ?? ""}](${source})`
      : ""
  }
  const text = [...node.childNodes].map(markdownOf).join("")
  const mark = node.nodeName === "A" ? element.getAttribute("href") : marks[element.localName]
  return mark && text.trim() ? `<${mark}>${text.trim()}</>` : text
}

/** The blocks that are read: of the same ones in a row, the extraction keeps the first (`dedupeAdjacentBlocks`). */
function withoutRepeats(blocks: Element[]): Element[] {
  let last = ""
  return blocks.filter((block) => {
    const own = markdownOf(block).replace(/\s+/g, " ").trim()
    if (!own || own === last) return false
    last = own
    return true
  })
}

/**
 * The nodes of each line that a block becomes: `figureToMarkdown`, `listToMarkdown` with `listItemToMarkdownLines`, and
 * `collectRows` in articleImportTable.ts. Code and images have none, as `getSpeakableChunkText` in ttsText.ts drops them.
 */
function linesOf(block: Element): Node[][] {
  const children = [...block.children]
  switch (block.localName) {
    case "pre":
    case "img":
      return []
    case "figure":
      return children.flatMap(linesOf)
    case "ul":
    case "ol":
      return children
        .filter((child) => child.localName === "li")
        .flatMap((item) => [
          [...item.childNodes].filter((child) => !isList(child)),
          ...[...item.children].filter(isList).flatMap(linesOf)
        ])
    case "table":
      return [...block.querySelectorAll("tr")]
        .filter((row) => row.closest("table") === block)
        .map((row) => [...row.children])
    default:
      return [[block]]
  }
}

/** `isListElement`. */
const isList = (node: Node) => node.nodeName === "UL" || node.nodeName === "OL"

/** A line's text, with the position in the page of each of its characters, or -1. */
type Line = { text: string; at: number[] }

/** The lines of the article in the marked page, the title first. `pageText` is what its marks count. */
function readLines(page: Document, pageText: string): Line[] {
  const readLine = lineReader(pageText)
  // `chooseArticleTitle`, for a title that is a heading of the page. `removeLeadingTitle` is not followed: a title that
  // the body repeats is one more line here, and the matching passes over it.
  const title = page.querySelector("h1")
  const lines = title ? [readLine([title])] : []
  // `extractReadableArticle`.
  const content = new Readability<Node>(page, { charThreshold, serializer: (node) => node }).parse()
    ?.content as Element | undefined
  // `isTopLevelReadableBlock`.
  const blocks = [...(content?.querySelectorAll(blockSelector) ?? [])].filter(
    (it) => !it.parentElement?.closest(blockSelector)
  )
  // Repeats are read here too: `readLine` counts an element's pieces of text.
  const read = new Map(blocks.map((block) => [block, linesOf(block).map(readLine)]))
  for (const block of withoutRepeats(blocks)) lines.push(...read.get(block)!)
  // `readableHtmlToText`: an article with no block besides its title is read as one line, as when its paragraphs are
  // <section> elements.
  const onlyTitle = lines.every(
    ({ text }) => !text.trim() || (title && keyOf(text) === keyOf(lines[0]!.text))
  )
  if (content && onlyTitle) lines.push(readLine([content]))
  return lines
}

/** Characters that the way through Markdown can add or drop. */
const unstable = /[\s\\'`*]/
const keyOf = (text: string) =>
  text
    .split("")
    .filter((it) => !unstable.test(it))
    .join("")

export const parseHtml = (html: string) => new DOMParser().parseFromString(html, "text/html")

/**
 * A copy of the page with the positions of its text written on it, or null when the copy holds its text in another order
 * than the page, as when a script put text straight into a <table>.
 */
export function markPage({ html, text }: Page): Document | null {
  const marked = parseHtml(html)
  const own = readText(marked)
  if (own.text !== text) return null
  own.pieces.forEach(markStart)
  return marked
}

export function locateSentences(page: Page, sentences: string[]): Run[] {
  const marked = markPage(page)
  return marked ? locateIn(marked.documentElement.outerHTML, page, sentences) : []
}

/** The same in the HTML of a marked page, or of a part of one. */
export function locateIn(
  markedHtml: string,
  { url, text }: Pick<Page, "url" | "text">,
  sentences: string[]
): Run[] {
  const lines = readLines(parseHtml(arrangePage({ html: markedHtml, sourceUrl: url })), text)
  const owners = new Int32Array(text.length).fill(-1)
  for (const [index, at] of pair(sentences.map(keyOf), lines.flatMap(cutLine))) {
    for (const position of at) if (position >= 0 && owners[position]! < 0) owners[position] = index
  }
  return toRuns(owners)
}

/**
 * Writes on the element that holds the piece of text where it starts.
 * Readability moves the text of a <div> into new paragraphs and drops the <div>, so there each piece gets an element of
 * its own to carry its mark: <data>, which Readability takes for a part of the text and counts nowhere.
 */
function markStart({ node, from }: Piece) {
  let parent = node.parentElement!
  if (parent.localName === "div") {
    parent = node.ownerDocument.createElement("data")
    node.replaceWith(parent)
    parent.append(node)
  }
  parent.setAttribute(
    startsAttribute,
    `${parent.getAttribute(startsAttribute) ?? ""} ${from}`.trim()
  )
}

function lineReader(pageText: string) {
  // How many of an element's pieces of text were read, by where the first one starts: a split paragraph has the mark on
  // each part.
  const read = new Map<number, number>()
  const startOf = (node: Node): number => {
    const holder = node.parentElement?.closest(`[${startsAttribute}]`)
    const own = withoutSpace(node.nodeValue!)
    if (!holder || !own) return -1
    const starts = startsOf(holder)
    const first = read.get(starts[0]!) ?? 0
    const piece = starts
      .map((_, i) => (first + i) % starts.length)
      .find((i) => pageText.startsWith(own, starts[i]))
    if (piece === undefined) return -1
    read.set(starts[0]!, piece + 1)
    return starts[piece]!
  }
  return (nodes: Node[]): Line => {
    const line: Line = { text: "", at: [] }
    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        let position = startOf(node)
        for (const character of node.nodeValue!.split("")) {
          line.text += character
          line.at.push(position < 0 || /\s/.test(character) ? -1 : position++)
        }
        return
      }
      node.childNodes.forEach(visit)
      if (["BR", "TD", "TH"].includes(node.nodeName)) {
        line.text += " "
        line.at.push(-1)
      }
    }
    nodes.forEach(visit)
    return line
  }
}

type Shown = { key: string; at: number[] }

/** The line's sentences, each with the positions from its start to the start of the next. */
function cutLine({ text, at }: Line): Shown[] {
  const kept = text.split("").flatMap((character, i) => (unstable.test(character) ? [] : [i]))
  const key = kept.map((i) => text[i]).join("")
  let end = 0
  const parts = splitLine(getSpeakableChunkText(text.replace(/\s+/g, " ").trim())).map(
    (sentence) => {
      const part = keyOf(sentence)
      // A sentence with an address in it is not in the line as it is spoken: it starts where the last one ended.
      const found = key.indexOf(part, end)
      const from = found < 0 ? end : found
      if (found >= 0) end = found + part.length
      return { key: part, from }
    }
  )
  const startOf = (part = { from: kept.length }) => kept[part.from] ?? at.length
  return parts.map((part, i) => ({
    key: part.key,
    at: at.slice(startOf(part), startOf(parts[i + 1]))
  }))
}

/** Matches the two lists in order. Where they differ, it goes on from the nearest pair that is equal. */
function pair(read: string[], shown: Shown[]): [index: number, at: number[]][] {
  const pairs: [number, number[]][] = []
  let next = nearestEqual(read, 0, shown, 0)
  while (next) {
    const [r, s] = next
    pairs.push([r, shown[s]!.at])
    next = nearestEqual(read, r + 1, shown, s + 1)
  }
  return pairs
}

function nearestEqual(
  read: string[],
  r: number,
  shown: Shown[],
  s: number
): [number, number] | null {
  for (let skipped = 0; skipped < read.length - r + shown.length - s; skipped++) {
    for (
      let i = Math.max(r, r + skipped - (shown.length - s - 1));
      i <= r + skipped && i < read.length;
      i++
    ) {
      const j = s + skipped - (i - r)
      if (read[i] === shown[j]?.key) return [i, j]
    }
  }
  return null
}

function toRuns(owners: Int32Array): Run[] {
  const runs: Run[] = []
  owners.forEach((index, position) => {
    if (index < 0) return
    const last = runs.at(-1)
    if (last?.index === index && last.to === position) last.to += 1
    else runs.push({ from: position, to: position + 1, index })
  })
  return runs
}
