// @vitest-environment jsdom
// How the article's page scrolls along with the mark. The layout is a stand-in: ten sentences, 100 pixels apart, in a
// window 300 pixels high.
import { beforeEach, describe, expect, it } from "vitest"
import { createMarks } from "../../src/page/marks"
import { readText } from "../../src/page/text"
import type { View } from "../../src/page/view"

const lineHeight = 20
const windowHeight = 300
/** How far the text is scrolled, and the part of the window that it shows in. */
let scrolled: number
let top: number
let bottom: number

const sentenceAt = (index: number) => document.querySelectorAll("p")[index]!
/** Where the sentence is in the window now. */
const placeOf = (index: number) => top + index * 100 - scrolled
const boxOf = (node: Node) => {
  const index = [...document.querySelectorAll("p")].findIndex((it) => it.contains(node))
  return new DOMRect(0, placeOf(index), 200, lineHeight)
}

function open(html: string) {
  document.body.innerHTML = html
  const highlights = new Map<string, Set<Range>>()
  const view = {
    document,
    innerHeight: windowHeight,
    getComputedStyle: (element: Element) => getComputedStyle(element),
    CSS: { highlights },
    Highlight: Set
  } as unknown as View
  const { pieces } = readText(document)
  const marks = createMarks(view)
  const runs = pieces.map(({ from, to }, index) => ({ from, to, index }))
  marks.locate(pieces, { runs, at: runs.length, count: 0 })
  return {
    mark: marks.mark,
    marked: () => [...highlights.get("chibi-mimi-reading")!].map(String).join("")
  }
}

const paragraphs = Array.from({ length: 10 }, (_, i) => `<p>文${i}。</p>`).join("")

/** Lets the element scroll, by the amounts that the page asks for. */
function scrollable(element: Element) {
  Object.defineProperty(element, "scrollHeight", { value: 1000, configurable: true })
  Object.defineProperty(element, "clientHeight", { value: 200, configurable: true })
  element.scrollBy = ((by: ScrollToOptions) => {
    scrolled += by.top!
  }) as Element["scrollBy"]
}

beforeEach(() => {
  scrolled = 0
  top = 0
  bottom = windowHeight
  document.head.innerHTML = ""
  document.documentElement.style.overflowY = "visible"
  document.body.removeAttribute("style")
  Object.defineProperty(document, "scrollingElement", {
    value: document.documentElement,
    configurable: true
  })
  scrollable(document.documentElement)
  Element.prototype.checkVisibility = () => true
  Element.prototype.getBoundingClientRect = function (this: Element) {
    return this.id === "reader" ? new DOMRect(0, 0, 1, 1) : new DOMRect(0, top, 200, bottom - top)
  }
  Range.prototype.getClientRects = function (this: Range) {
    return [boxOf(this.startContainer)] as unknown as DOMRectList
  }
  Range.prototype.getBoundingClientRect = function (this: Range) {
    return boxOf(this.startContainer)
  }
  document.elementFromPoint = (_x, y) => {
    if (y < top || y >= bottom) return null
    const index = Array.from({ length: 10 }, (_, i) => i).find(
      (i) => y >= placeOf(i) && y < placeOf(i) + lineHeight
    )
    return index === undefined ? document.body : sentenceAt(index)
  }
})

describe.each([
  ["the window", () => open(paragraphs)],
  [
    "the window, when only <body> is set to scroll",
    () => {
      document.body.style.overflowY = "auto"
      scrollable(document.body)
      document.body.scrollBy = () => expect.unreachable("<body> does not scroll by itself")
      return open(paragraphs)
    }
  ],
  [
    "a box in the page",
    () => {
      top = 40
      bottom = 250
      const page = open(`<div id="box" style="overflow-y: auto">${paragraphs}</div>`)
      scrollable(document.querySelector("#box")!)
      return page
    }
  ]
])("an article that scrolls in %s", (_, openPage) => {
  it("stays where it is while the sentences are on the screen, and then brings the next to the upper third", () => {
    const { mark, marked } = openPage()
    mark(0)
    mark(1)
    expect(scrolled).toBe(0)
    mark(5)
    expect(marked()).toBe("文5。")
    expect(placeOf(5)).toBeCloseTo(top + (bottom - top) / 3)
  })

  it("is left where the user scrolled to, and follows again when the mark is back on the screen", () => {
    const { mark, marked } = openPage()
    mark(0)
    scrolled = 700
    mark(1)
    expect(marked()).toBe("文1。")
    expect(scrolled).toBe(700)
    scrolled = 0
    mark(6)
    expect(placeOf(6)).toBeCloseTo(top + (bottom - top) / 3)
  })
})

describe("text that is only for screen readers", () => {
  it("does not get the mark, which stays on the sentence before it", () => {
    const { mark, marked } = open(
      `<p>文0。</p><div id="reader" style="overflow: hidden"><p>文1。</p></div><p>文2。</p>`
    )
    mark(0)
    mark(1)
    expect(marked()).toBe("文0。")
    mark(2)
    expect(marked()).toBe("文2。")
  })
})
