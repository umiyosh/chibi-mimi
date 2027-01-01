// @vitest-environment jsdom
/// <reference types="vite/client" />
// Which sentence each part of a page belongs to, asked the way a click asks it: by a position in the page's text.
import { describe, expect, it } from "vitest"
import { extractArticle } from "../../src/article"
import { locateSentences } from "../../src/locate"
import { toSentences } from "../../src/speech"
import blog from "../e2e/fixtures/blog.html?raw"
import div from "../e2e/fixtures/div.html?raw"
import news from "../e2e/fixtures/news.html?raw"
import tech from "../e2e/fixtures/tech.html?raw"
import zenn from "../e2e/fixtures/zenn.html?raw"

const words = (text: string) => text.replace(/\s/g, "")

function open(html: string, url = "https://example.com/post") {
  const page = new DOMParser().parseFromString(html, "text/html")
  page.querySelectorAll("script, style, noscript").forEach((it) => it.remove())
  const text = words(page.documentElement.textContent)
  const sentences = toSentences(extractArticle({ html, sourceUrl: url }))
  const runs = locateSentences({ html, url, text }, sentences)
  return {
    sentences,
    /** The text on the page that a click turns into the sentence `index`. */
    shown: (index: number) =>
      runs
        .filter((run) => run.index === index)
        .map(({ from, to }) => text.slice(from, to))
        .join(""),
    /** Where on the page the text of the sentence `index` starts. */
    start: (index: number) => runs.find((run) => run.index === index)?.from,
    /** The sentences that clicks on the element's text lead to, by number. */
    under: (selector: string) => {
      const before = page.createRange()
      const element = page.querySelector(selector)!
      before.setStart(page.documentElement, 0)
      before.setEndBefore(element)
      const from = words(before.toString()).length
      const to = from + words(element.textContent).length
      return [
        ...new Set(runs.filter((run) => run.from < to && from < run.to).map((run) => run.index))
      ]
    }
  }
}

const article = (
  body: string,
  around = ""
) => `<!doctype html><html lang="ja"><head><title>時計台の話 | 町の便り</title>
  <style>p { color: black }</style><script>const text = "時計台の話";</script></head>
  <body><nav><a href="/">時計台の話</a></nav><noscript>表示できません。</noscript>
  <article><h1 id="title">時計台の話</h1>
  <p id="first">川辺に立つ時計台の針が、百年ぶりに動き出しました。町の有志が三年かけて、すべての歯車を直しました。</p>
  ${body}
  <p id="last">来年の春には、中を歩ける見学会が開かれます。鐘の音は遠くの橋まで届きます。</p></article>${around}</body></html>`

describe("locateSentences on the sentences of an article", () => {
  it.each([
    ["a blog post", blog, undefined],
    ["a news article with a table", news, undefined],
    ["a technical article with code, a table and a list", tech, undefined],
    ["a Zenn article with notes", zenn, "https://zenn.dev/someone/articles/watering"],
    [
      "2,000 paragraphs",
      article(
        Array.from(
          { length: 2000 },
          (_, i) => `<p>第${i + 1}段落です。ここで終わります。</p>`
        ).join("")
      ),
      undefined
    ]
  ])("finds every sentence of %s where its words are", (_, html, url) => {
    const { sentences, shown } = open(html, url)
    expect(sentences.length).toBeGreaterThan(9)
    expect(sentences.map((_, i) => shown(i))).toEqual(sentences.map(words))
  })

  it("finds the paragraphs that GIGAZINE puts into one element", () => {
    const { sentences, shown } = open(
      `<html><body><div id="article"><div class="cntimage"><time>2026年12月01日</time><h1>時計台の話</h1>
       <p class="preface"><br>川辺に立つ時計台の針が、百年ぶりに動き出しました。<br><br>町の有志が直しました。<b>鐘</b>も鳴ります。<br><br>町の有志が直しました。<br>春には見学会が開かれます。<br></p>
       </div></div></body></html>`,
      "https://gigazine.net/news/clock/"
    )
    expect(sentences.slice(1)).toEqual([
      "川辺に立つ時計台の針が、百年ぶりに動き出しました。",
      "町の有志が直しました。",
      "鐘も鳴ります。",
      "町の有志が直しました。",
      "春には見学会が開かれます。"
    ])
    expect(sentences.map((_, i) => shown(i))).toEqual(sentences.map(words))
  })

  const paragraphs = Array.from(
    { length: 12 },
    (_, i) =>
      `第${i + 1}段落では、灯台の仕事を順に説明します。続きは第${i + 1}段落の終わりにあります。`
  )
  const each = (wrap: (text: string, i: number) => string) => paragraphs.map(wrap).join("")
  const divs = each((text) => `<div>${text}</div>`)
  it.each([
    ["p", each((text) => `<p>${text}</p>`)],
    ["div", divs],
    ["div with one br between them", `<div>${paragraphs.join("<br>")}</div>`],
    ["div with two br between them", `<div>${paragraphs.join("<br><br>")}</div>`],
    ["div in div", each((text) => `<div><div>${text}</div></div>`)],
    ["p and div by turns", each((text, i) => (i % 2 ? `<div>${text}</div>` : `<p>${text}</p>`))],
    [
      "div with a link and spaces",
      each(
        (text) =>
          `<div>\n  ${text.slice(0, 5)} <a href="/x">${text.slice(5, 9)}</a>  <b>${text.slice(9, 12)}</b>${text.slice(12)}\n</div>`
      )
    ],
    ["div in an article that is found at the second try", `<div class="comment">${divs}</div>`],
    ["section", each((text) => `<section>${text}</section>`)],
    ["no element of their own", paragraphs.join("<br>")]
  ])("finds all 25 sentences of 12 paragraphs written as %s", (_, body) => {
    const { sentences, shown } = open(
      `<html><head><title>灯台の話</title></head><body><article><h1>灯台の話</h1>${body}</article></body></html>`
    )
    expect(sentences).toHaveLength(25)
    const written = paragraphs.flatMap((text) => text.split(/(?<=。)/))
    expect(sentences.map((_, i) => shown(i))).toEqual(["灯台の話", ...written])
  })
})

describe("locateSentences on text that is on the page more than once", () => {
  it("tells repeated sentences, links and blocks apart when paragraphs are div elements", () => {
    const { sentences, shown, under } = open(div)
    const bell = "鐘が鳴りました。"
    expect(sentences).toEqual([
      "港の灯台の仕事",
      "朝は日が昇る前に起きて、海に面した大きな窓を一枚ずつ磨きます。",
      bell,
      "昼は倉庫から油の缶を運び、塔の上の小さな部屋に並べておきます。",
      bell,
      "階段は百段あります。",
      "夕方には、灯りの具合を確かめてから、記録の帳面に時刻を書きます。",
      bell,
      "手順は 手入れの記録 に まとめてあります。",
      "続きは明日書きます。",
      "夜は、沖を通る船の数を数えて、一時間ごとに帳面に書き足します。",
      bell,
      "帳面は棚に置きます。",
      "棚は三段あります。",
      "上の段が今年の分です。"
    ])
    expect(sentences.map((_, i) => shown(i))).toEqual(sentences.map(words))
    expect(
      Object.fromEntries(
        [
          "plain",
          "lines",
          "nested",
          "ad",
          "inline",
          "link",
          "bold",
          "paragraph",
          "blocks",
          "inner"
        ].map((id) => [id, under(`#${id}`)])
      )
    ).toEqual({
      plain: [1, 2],
      lines: [3, 4, 5],
      nested: [6, 7],
      ad: [],
      inline: [8, 9],
      link: [8],
      bold: [8],
      paragraph: [10, 11],
      blocks: [12, 13, 14],
      inner: [13]
    })
  })

  it("tells the places of a repeated sentence apart", () => {
    const again = "鐘が鳴りました。"
    const { sentences, under } = open(
      article(
        `<p id="a">${again}</p><p id="b">朝の話です。${again}</p><h2 id="c">${again}</h2><p id="d">夜の話です。</p>`
      )
    )
    expect(sentences.slice(3, 8)).toEqual([again, "朝の話です。", again, again, "夜の話です。"])
    expect([under("#a"), under("#b"), under("#c"), under("#d")]).toEqual([[3], [4, 5], [6], [7]])
  })
})

describe("locateSentences on blocks that repeat the one before them", () => {
  // The extraction reads a block once when the same one follows it, so the page can have more of them than there are
  // sentences. `read` is, for each block, whether it is read; a click on one that is not does nothing.
  const bell = "鐘が鳴りました。"
  const numbered = Array.from(
    { length: 8 },
    (_, i) => `<p>これは番号${i + 1}番の港の話です。${bell}</p>`
  )
  const bells = (count: number, tag = "p") =>
    Array.from({ length: count }, () => `<${tag}>${bell}</${tag}>`)
  it.each<[name: string, blocks: string[], unread: number[]]>([
    [
      "the same paragraph three times, then its words at the end of eight others",
      [...bells(3), ...numbered],
      [1, 2]
    ],
    ["the same <div> three times", [...bells(3, "div"), ...numbered], [1, 2]],
    [
      "the same words in <p> and <div> by turns",
      [...bells(1), ...bells(1, "div"), ...bells(1), ...numbered],
      [1, 2]
    ],
    ["one of each", [...bells(1), ...numbered], []],
    [
      "repetitions with another paragraph between them",
      [
        ...bells(1),
        "<p>朝の話です。</p>",
        ...bells(1),
        "<p>夜の話です。</p>",
        ...bells(1),
        ...numbered
      ],
      []
    ],
    [
      "two runs of repetitions",
      [...bells(2), numbered[0]!, ...bells(3), ...numbered.slice(1)],
      [1, 4, 5]
    ],
    [
      "a repetition, then a paragraph that starts with its words",
      [...bells(2), `<p>${bell}夜になりました。</p>`, ...numbered],
      [1]
    ],
    [
      "an empty paragraph between two that are the same",
      [...bells(1), "<p> </p>", ...bells(1), ...numbered],
      [2]
    ],
    [
      "code between two that are the same",
      [...bells(1), "<pre>gear = 1</pre>", ...bells(1), ...numbered],
      []
    ],
    [
      "the same words as a paragraph, a heading and in bold",
      [...bells(1), `<h2>${bell}</h2>`, `<p><b>${bell}</b></p>`, ...numbered],
      []
    ],
    [
      "links with the same words to different pages",
      ["/1", "/2", "/2"]
        .map(
          (to) =>
            `<p>${bell.slice(0, 2)}<a href="https://example.com${to}">${bell.slice(2)}</a></p>`
        )
        .concat(numbered),
      [2]
    ],
    ["the same items in a list", [`<ul>${bells(3, "li").join("")}</ul>`, ...numbered], []],
    [
      "the same list twice",
      [...Array.from({ length: 2 }, () => `<ul>${bells(2, "li").join("")}</ul>`), ...numbered],
      [1]
    ]
  ])("answers a click with the sentence at that place for %s", (_, blocks, unread) => {
    const ids = blocks.map((_, i) => `#b${i}`)
    const { sentences, under } = open(
      article(blocks.map((it, i) => it.replace(/^<\w+/, `$& id="b${i}"`)).join(""))
    )
    let next = 3
    const expected = blocks.map((block, i) => {
      const count = unread.includes(i) ? 0 : (block.match(/。/g) ?? []).length
      return Array.from({ length: count }, () => next++)
    })
    expect(sentences).toHaveLength(next + 2)
    expect(ids.map(under)).toEqual(expected)
  })

  it("answers a click with the sentence at that place when one paragraph of GIGAZINE holds the repetitions", () => {
    const { sentences, shown, start, under } = open(
      `<html><body><div id="article"><div class="cntimage"><h1>時計台の話</h1>
       <p class="preface">川辺に立つ時計台の針が、百年ぶりに動き出しました。<br><br>${bell}<br><br>${bell}<br><br>${bell}<br><span id="same">夜になりました。</span><br><br>朝の話です。<br><br><b id="bold">${bell}</b><br></p>
       </div></div></body></html>`,
      "https://gigazine.net/news/clock/"
    )
    expect(sentences.slice(2)).toEqual([bell, bell, "夜になりました。", "朝の話です。", bell])
    expect(sentences.map((_, i) => shown(i))).toEqual(sentences.map(words))
    expect([under("#same"), under("#bold")]).toEqual([[4], [6]])
    // The second time it is read is in the paragraph of #same, not in one of the two that are left out.
    expect(start(3)).toBe(start(4)! - bell.length)
  })
})

describe("locateSentences on each kind of block that the extraction knows", () => {
  // A kind that vendor/atodekiku comes to read otherwise fails here. Without this, clicks on it would just do nothing.
  const kinds: [kind: string, block: string, read: string[]][] = [
    ...["h1", "h2", "h3", "h4", "h5", "h6"].map((tag): [string, string, string[]] => [
      tag,
      `<${tag}>歯車の<b>手入れ</b></${tag}>`,
      ["歯車の手入れ"]
    ]),
    [
      "p",
      "<p>油を<em>少し</em>さします。<br>布で拭きます。</p>",
      ["油を少しさします。", "布で拭きます。"]
    ],
    [
      "ul with a list in it",
      "<ul><li>道具をそろえる<ul><li>油の缶</li><li>布</li></ul></li><li>歯車を外す</li></ul>",
      ["道具をそろえる", "油の缶", "布", "歯車を外す"]
    ],
    [
      "ol with a list in it",
      "<ol><li><p>歯車を外す</p><ol><li>ねじを回す</li></ol></li><li>歯車を洗う</li></ol>",
      ["歯車を外す", "ねじを回す", "歯車を洗う"]
    ],
    ["li without a list", "<li>歯車を外す</li>", ["歯車を外す"]],
    ["blockquote", "<blockquote>針は動く。鐘は鳴る。</blockquote>", ["針は動く。", "鐘は鳴る。"]],
    [
      "blockquote with paragraphs",
      "<blockquote><p>針は動く。</p><p>鐘は鳴る。</p></blockquote>",
      ["針は動く。", "鐘は鳴る。"]
    ],
    [
      "figure with an image",
      `<figure><img src="/gear.png" alt="歯車の写真"><figcaption>直した歯車</figcaption></figure>`,
      ["直した歯車"]
    ],
    [
      "figure with a table",
      "<figure><table><tr><th>部品</th><td>歯車</td></tr></table><figcaption>部品の表</figcaption></figure>",
      ["部品 歯車", "部品の表"]
    ],
    [
      "figure with a list",
      "<figure><ul><li>大きい歯車</li><li>小さい歯車</li></ul></figure>",
      ["大きい歯車", "小さい歯車"]
    ],
    [
      "figure with code",
      "<figure><pre>gear = 1</pre><figcaption>歯車の数</figcaption></figure>",
      ["歯車の数"]
    ],
    ["figcaption without a figure", "<figcaption>直した歯車</figcaption>", ["直した歯車"]],
    [
      "table",
      "<table><thead><tr><th>部品</th><th>数</th></tr></thead><tbody><tr><td><p>歯車</p></td><td>三十</td></tr></tbody></table>",
      ["部品 数", "歯車 三十"]
    ],
    [
      "table in a table, then words of the inner one",
      "<figure><table><tr><th>部品</th><th>数</th></tr><tr><td>歯車<table><tr><td>大</td></tr><tr><td>小</td></tr></table></td><td>三十</td></tr></table><figcaption>大</figcaption></figure>",
      ["部品 数", "歯車大小 三十", "大"]
    ],
    ["pre", "<pre>gear = 1</pre>", []],
    ["img", `<img src="/gear.png" alt="歯車の写真">`, []]
  ]
  it.each(kinds)(
    "finds the sentences of %s, and reads the same one after it once",
    (_, block, read) => {
      const { sentences, shown, under } = open(
        article(
          `<div id="once">${block}</div><div id="again">${block}</div><p id="next">これは次の段落です。</p>`
        )
      )
      expect(sentences.slice(3, -2)).toEqual([...read, "これは次の段落です。"])
      expect(sentences.map((_, i) => shown(i))).toEqual(sentences.map(words))
      expect(under("#once")).toEqual(read.map((_, i) => 3 + i))
      expect(under("#again")).toEqual([])
      expect(under("#next")).toEqual([3 + read.length])
    }
  )
})

describe("locateSentences on text that is not read, or is spoken otherwise", () => {
  it("has no sentence for text that is not read, even with the words of one that is", () => {
    const copied = "町の有志が三年かけて、すべての歯車を直しました。"
    const { sentences, under } = open(
      article(
        `<aside id="ad" class="ad">${copied}</aside><pre id="code"><code>${copied}</code></pre><p id="body">${copied}</p>`,
        `<aside id="side"><p>${copied}</p></aside><footer id="foot">${copied}</footer>`
      )
    )
    expect(sentences.filter((it) => it === copied)).toHaveLength(2)
    expect([under("nav"), under("#ad"), under("#code"), under("#side"), under("#foot")]).toEqual([
      [],
      [],
      [],
      [],
      []
    ])
    expect([under("#title"), under("#first"), under("#body"), under("#last")]).toEqual([
      [0],
      [1, 2],
      [3],
      [4, 5]
    ])
  })

  it("finds sentences that are spoken otherwise than they are written", () => {
    const { sentences, under } = open(
      article(`<p id="note">歯車は三十枚あります<sup><a href="https://example.com/n1">[1]</a></sup>。<code id="code">gear_1</code>が最も大きい歯車です。</p>
        <p id="url">図面は <span id="address">https://example.com/gears</span> で見られます。鐘の図面もあります。</p>
        <ul id="list"><li id="outer">道具をそろえる<ul><li id="inner">油をさす</li></ul></li></ul>
        <table><tr><th id="cell">部品</th><th>数</th></tr><tr><td>歯車</td><td id="count">三十</td></tr></table>
        <p id="long">${"長い文章が続きます、".repeat(20)}<b id="end">おわり</b>。</p>`)
    )
    expect(sentences.join("\n")).not.toContain("https://")
    expect([under("#note"), under("#code"), under("#url"), under("#address")]).toEqual([
      [3, 4],
      [4],
      [5, 6],
      [5]
    ])
    expect([under("#inner"), under("#cell"), under("#count")]).toEqual([[8], [9], [10]])
    expect(under("#outer")).toEqual([7, 8])
    expect(sentences[under("#end")[0]!]).toMatch(/おわり。$/)
    expect(under("#last")).toEqual([sentences.length - 2, sentences.length - 1])
  })

  it("finds nothing rather than something wrong when the page's text is not the text of its HTML", () => {
    const html = article("")
    expect(
      locateSentences({ html, url: "https://example.com/post", text: "別の順に並んだ文字" }, [
        "時計台の話"
      ])
    ).toEqual([])
  })
})
