// @vitest-environment jsdom
// The article of a page that other pages were joined to: what is read, in which order, and where on the page it is.
import { describe, expect, it } from "vitest"
import { readText, withoutSpace } from "../../src/page/text"
import { readAdded, readPage } from "../../src/pages"

const url = "https://example.com/post"
const title = "港町の三日間"
/** The paragraphs of a page, each of two sentences. */
const paragraphs = (page: number, count: number) =>
  Array.from({ length: count }, (_, i) => [
    `${page}ページ目の${i + 1}番目の段落は、港町の朝を書きます。`,
    `港の${page}の${i + 1}番目の船が、ゆっくりと出ていきました。`
  ])
const textOf = (page: number, count: number) =>
  paragraphs(page, count)
    .map((sentences) => `<p>${sentences.join("")}</p>`)
    .join("")
const heading = `<h1>${title}</h1>`
const extras = (page: number) =>
  `<div class="ad"><p>広告です。新しい帽子を、半額で売っています。</p></div>
   <div class="pager"><a href="?p=${page - 1}">前へ</a> ${page} / 3 <a href="?p=${page + 1}">次へ</a></div>
   <div class="related"><h2>関連記事</h2><ul><li><a href="/a">港の食堂が、新しい献立を始めました</a></li></ul></div>`

const bars = {
  uAutoPagerize: (page: number) =>
    `<div id="uAutoPagerize-divider-${page}" class="autopagerize_page_info"><div class="autopagerize_page_info_inner"><a class="autopagerize_link">Page: ${page}</a></div></div>`,
  AutoPagerize: (page: number) =>
    `<hr class="autopagerize_page_separator"><p class="autopagerize_page_info">page: <a class="autopagerize_link">${page}</a></p>`,
  none: () => ""
}
type Way = keyof typeof bars

const site = (body: string) =>
  `<!doctype html><html lang="ja"><head><title>${title} | みさき新聞</title></head><body>
   <nav><a href="/">ホーム</a></nav>${body}<footer>フッターの文は読まれません</footer></body></html>`
const join = (counts: number[], way: Way, wrap: (text: string, page: number) => string) =>
  counts.map((count, i) => (i ? bars[way](i + 1) : "") + wrap(textOf(i + 1, count), i + 1)).join("")

/** The part of the page that comes again with each page joined to it. */
const shapes: Record<string, (counts: number[], way: Way) => string> = {
  "the whole <article>": (counts, way) =>
    site(
      `<main>${join(counts, way, (text, page) => `<article>${heading}<div class="body">${text}</div>${extras(page)}</article>`)}</main>`
    ),
  "a <div> with an id right under <body>": (counts, way) =>
    site(
      join(
        counts,
        way,
        (text, page) =>
          `<div id="main">${heading}<div class="body">${text}</div>${extras(page)}</div>`
      )
    ),
  "the text's <div>": (counts, way) =>
    site(
      `<main><article>${heading}${join(counts, way, (text) => `<div class="body">${text}</div>`)}${extras(1)}</article></main>`
    ),
  "the paragraphs": (counts, way) =>
    site(
      `<main><article>${heading}${join(counts, way, (text) => text)}</article>${extras(1)}</main>`
    )
}

const open = (html: string) => new DOMParser().parseFromString(html, "text/html")
const pageOf = (document: Document) => ({
  html: document.documentElement.outerHTML,
  url,
  text: readText(document).text
})
/** What each sentence covers on the page. */
const shown = (text: string, count: number, runs: { from: number; to: number; index: number }[]) =>
  Array.from({ length: count }, (_, i) =>
    runs
      .filter(({ index }) => index === i)
      .map(({ from, to }) => text.slice(from, to))
      .join("")
  )

const read = (html: string) => {
  const page = pageOf(open(html))
  const reading = readPage(page)
  return {
    ...reading,
    shown: shown(page.text, reading.sentences.length, reading.locate().runs)
  }
}
/** The page `before`, and what is read of it once it has become `after`. */
const grow = (before: string, after: string) => {
  const old = pageOf(open(before))
  const { title, lines, sentences: known, locate } = readPage(old)
  const page = pageOf(open(after))
  // The old text up to where the two differ, and the end that they share.
  let from = 0
  while (from < old.text.length && old.text[from] === page.text[from]) from += 1
  let end = 0
  while (end < old.text.length - from && old.text.at(-1 - end) === page.text.at(-1 - end)) end += 1
  const added = [{ from, to: page.text.length - end }]
  const moved = page.text.length - old.text.length
  const read = locate().runs.map((run) =>
    run.from < from ? run : { ...run, from: run.from + moved, to: run.to + moved }
  )
  const next = readAdded({ ...page, added, read }, { title, lines: new Set(lines) })
  const at = Math.min(next.after + 1, known.length)
  return {
    sentences: next.sentences,
    shown: shown(page.text, next.sentences.length, next.runs),
    all: [...known.slice(0, at), ...next.sentences, ...known.slice(at)]
  }
}
const sentencesOf = (...counts: number[]) =>
  counts.flatMap((count, i) => paragraphs(i + 1, count).flat())

describe("an article in joined pages", () => {
  const cases = Object.keys(shapes).flatMap((shape) =>
    (["uAutoPagerize", "AutoPagerize", "none"] as Way[]).flatMap((way) =>
      [
        [4, 4, 4],
        [2, 7, 5],
        [6, 5, 1]
      ]
        // Readability drops a last <div> of under 100 characters, and here nothing says that it is a page.
        .filter(([, , last]) => last! > 1 || way !== "none" || shape !== "the text's <div>")
        .map((counts) => [shape, way, counts] as const)
    )
  )
  it.each(cases)("is read to its end: %s, bars of %s, %j paragraphs", (shape, way, counts) => {
    const all = read(shapes[shape]!([...counts], way))
    expect(all.title).toBe(title)
    expect(all.sentences).toEqual([title, ...sentencesOf(...counts)])
    expect(all.shown).toEqual(all.sentences.map(withoutSpace))
  })

  it.each(cases)(
    "goes on when a page comes: %s, bars of %s, %j paragraphs",
    (shape, way, counts) => {
      for (const pages of [1, 2]) {
        const before = shapes[shape]!(counts.slice(0, pages), way)
        const after = shapes[shape]!(counts.slice(0, pages + 1), way)
        const { sentences, shown } = grow(before, after)
        expect(sentences).toEqual(paragraphs(pages + 1, counts[pages]!).flat())
        expect(shown).toEqual(sentences.map(withoutSpace))
      }
    }
  )

  it("is read when the pages are rows of a table", () => {
    const row = (page: number) => `<tr><td><div>${textOf(page, 4)}</div></td></tr>`
    const bar = `<tr><td colspan="1">${bars.uAutoPagerize(2)}</td></tr>`
    const all = read(site(`${heading}<table><tbody>${row(1)}${bar}${row(2)}</tbody></table>`))
    expect(all.sentences.join("")).toContain(paragraphs(2, 4).flat().join(""))
    expect(all.sentences.join("")).not.toContain("Page")
  })

  it("does not say the title again when a page adds its number to it", () => {
    const pages = [1, 2, 3].map(
      (page) =>
        (page > 1 ? bars.uAutoPagerize(page) : "") +
        `<article><h1>${title}${page > 1 ? `（${page}/3ページ）` : ""}</h1><div class="body">${textOf(page, 4)}</div></article>`
    )
    expect(read(site(pages.join(""))).sentences).toEqual([title, ...sentencesOf(4, 4, 4)])
  })

  it("says the title of a page that is another article", () => {
    const next = "島の図書室"
    const html = (joined: string) =>
      site(
        `<main><article>${heading}<div class="body">${textOf(1, 4)}</div></article>${joined}</main>`
      )
    const other = `<article><h1>${next}</h1><div class="body">${textOf(2, 4)}</div></article>`
    const expected = [next, ...paragraphs(2, 4).flat()]
    expect(grow(html(""), html(bars.uAutoPagerize(2) + other)).sentences).toEqual(expected)
    // Put there by the site, and not by someone who joins pages: not this article any more.
    expect(grow(html(""), html(other)).sentences).toEqual([])
  })

  it("keeps a line that one page says twice, and drops it when the next page says it again", () => {
    const bell = "<p>鐘が鳴りました。</p>"
    const text = (page: number, joined: string) =>
      textOf(page, 2) + bell + textOf(page + 3, 2) + joined
    const all = read(
      site(
        `<article>${heading}${text(1, bell)}</article>${bars.AutoPagerize(2)}<article>${heading}${text(2, "")}</article>`
      )
    )
    expect(all.sentences.filter((it) => it === "鐘が鳴りました。")).toHaveLength(2)
    expect(all.sentences).toHaveLength(1 + 4 * 4 + 2)
  })
})

describe("an article in joined pages with lines at its end that the next page is put above", () => {
  // Readability takes short paragraphs like these beside the article for a part of it.
  const closing = [
    "Text and photos by the editors of Misaki News.",
    "Copyright © Misaki News, Inc. All Rights Reserved."
  ]
  const lines = closing.map((it) => `<p class="closing">${it}</p>`).join("")
  /** The text's part comes again in the first form, its paragraphs in the second. */
  const forms: Record<string, (counts: number[], way: Way) => string> = {
    "the text's <div>": (counts, way) =>
      site(
        `<main><article>${heading}${join(counts, way, (text) => `<div class="body">${text}</div>`)}${lines}</article></main>`
      ),
    "the paragraphs": (counts, way) =>
      site(
        `<main><article>${heading}<div class="body">${join(counts, way, (text) => text)}</div>${lines}</article></main>`
      )
  }
  const cases = Object.keys(forms).flatMap((form) =>
    (["uAutoPagerize", "AutoPagerize", "none"] as Way[]).map((way) => [form, way] as const)
  )

  it.each(cases)("is read in the order of the page: %s, bars of %s", (form, way) => {
    const all = read(forms[form]!([4, 7, 5], way))
    expect(all.sentences).toEqual([title, ...sentencesOf(4, 7, 5), ...closing])
    expect(all.shown).toEqual(all.sentences.map(withoutSpace))
  })

  it.each(cases)("goes on above them when a page comes: %s, bars of %s", (form, way) => {
    const page = forms[form]!
    const { sentences, shown, all } = grow(page([4, 7], way), page([4, 7, 5], way))
    expect(sentences).toEqual(paragraphs(3, 5).flat())
    expect(shown).toEqual(sentences.map(withoutSpace))
    expect(all).toEqual([title, ...sentencesOf(4, 7, 5), ...closing])
  })

  it.each([
    ["parts without a class", '<div id="lead12">この連載は、電子書籍でも読めます。</div>', ""],
    ["scripts", "<script>let a = 1</script>", "<script>let b = 2</script>"]
  ])("is read to its end with %s on both sides of the pages", (_, above, under) => {
    // By its class, Readability takes the text for something beside the article when there is more to choose from.
    const body = (page: number) => `<div class="media">${textOf(page, 6)}</div>`
    const popular = `<div id="popular">${textOf(8, 9)}</div>`
    const all = read(
      site(
        `<main>${heading}<div class="inner">${above}${body(1)}${bars.uAutoPagerize(2)}${body(2)}${popular}${under}</div></main>`
      )
    )
    expect(all.sentences.join("")).toContain(sentencesOf(6, 6).join(""))
  })

  it.each([
    ["between two paragraphs", (ad: string) => textOf(1, 5) + ad + textOf(2, 4), ""],
    [
      "in a place kept for it",
      (ad: string) => `${textOf(1, 6)}<div>${ad}</div>${textOf(2, 4)}`,
      ""
    ],
    ["under the text", () => textOf(1, 6), "ad"]
  ])("does not go on into an advertisement %s", (_, text, under) => {
    const ad = `<p>新しい帽子を、半額で売っています。${"冬の間だけの値段なので、早めに店へ来てください。".repeat(3)}</p>`
    const html = (shown: string) =>
      site(
        `<main><article>${heading}<div class="body">${text(under ? "" : shown)}</div>${under && shown ? `<div class="offer">${shown}</div>` : ""}${lines}</article></main>`
      )
    expect(grow(html(""), html(ad)).sentences).toEqual([])
  })
})

describe("an article on one page", () => {
  const single = (after: string) =>
    site(
      `<main><article>${heading}<div class="body">${textOf(1, 5)}</div></article>${after}</main>`
    )
  const comment = (text: string) =>
    `<div class="comment" id="comment"><p>${text}、という感想を書きました。灯台の話も、いつか読みたいです。</p></div>`

  it("stays as it is with comments that share an id by mistake", () => {
    const html = single([1, 2, 3].map((i) => comment(`${i}人目の読者です`)).join(""))
    expect(read(html).sentences).toEqual([title, ...sentencesOf(5)])
  })

  it.each([
    ["comments", Array.from({ length: 30 }, (_, i) => comment(`${i}人目の読者です`)).join("")],
    ["related articles", extras(1)],
    ["a banner", `<div class="ad"><p>${"新しい帽子を、半額で売っています。".repeat(4)}</p></div>`]
  ])("does not go on into %s that load late", (_, late) => {
    expect(grow(single(""), single(late)).sentences).toEqual([])
  })

  it.each([
    ["ids of their own", "first", "second"],
    ["one id", "question", "question"]
  ])("is read to its end with forms that have %s and a field named id", (_, ...ids) => {
    // As in a browser, where such a field hides the form's own id. jsdom leaves that out.
    Object.defineProperty(HTMLFormElement.prototype, "id", {
      configurable: true,
      get(this: HTMLFormElement): Element | string {
        return this.querySelector('[name="id"]') ?? this.getAttribute("id") ?? ""
      }
    })
    const again = "答えは下の欄に書き、終わったら次へ進みます。"
    const forms = ids.map(
      (id, i) =>
        `<form id="${id}" class="question">${textOf(i + 1, 4)}<p>${again}</p><input name="id"></form>`
    )
    try {
      const { sentences } = read(
        site(`<main><article>${heading}${forms.join("")}</article></main>`)
      )
      expect(sentences).toEqual([
        title,
        ...[1, 2].flatMap((n) => [...paragraphs(n, 4).flat(), again])
      ])
    } finally {
      Reflect.deleteProperty(HTMLFormElement.prototype, "id")
    }
  })

  it("does not go on into another article that takes its place", () => {
    const next = site(`<main><article><h1>島の図書室</h1>${textOf(2, 5)}</article></main>`)
    expect(grow(single(""), next).sentences).toEqual([])
  })

  it.each([
    [2, false],
    [3, true]
  ])("with %i of its 4 body sentences found on the page is clickable: %s", (found, clickable) => {
    const body = [
      "朝の港は静かです。",
      "船が沖へ出ます。",
      "市場に魚が並びます。",
      "夕方に船が戻ります。"
    ]
    // The extraction puts new text in the place of a link that runs a script, so its text is not found on the page.
    const lines = body.map((it, i) =>
      i < found ? `<p>${it}</p>` : `<p><a href="javascript:void(0)">${it}</a></p>`
    )
    const names = ["港町の朝。", "船と市場の一日。"]
    const html = site(`<article><h1>${names.join("")}</h1>${lines.join("")}</article>`)
    const { sentences, locate } = readPage(pageOf(open(html)))
    expect(sentences).toEqual([...names, ...body])
    const { runs, clickable: isClickable } = locate()
    expect([...new Set(runs.map(({ index }) => index))]).toHaveLength(names.length + found)
    expect(isClickable).toBe(clickable)
  })

  it("is not found on a page without one, with or without bars", () => {
    expect(() => read(site("<p>短い。</p>"))).toThrow()
    expect(() => read(site(`<p>短い。</p>${bars.uAutoPagerize(2)}<p>短い。</p>`))).toThrow()
  })
})
