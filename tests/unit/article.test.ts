// @vitest-environment jsdom
/// <reference types="vite/client" />
import { describe, expect, it } from "vitest"
import { extractArticle } from "../../src/article"
import { toSentences } from "../../src/speech"
import { extractReadableArticle } from "../../vendor/atodekiku/src/entities/article/import/articleImport"
import blog from "../e2e/fixtures/blog.html?raw"
import news from "../e2e/fixtures/news.html?raw"
import tech from "../e2e/fixtures/tech.html?raw"
import zenn from "../e2e/fixtures/zenn.html?raw"

// Written for this test in the shape of a GIGAZINE article page: paragraphs separated by <br><br> inside
// <p class="preface">, some of them full of links, and link lists after the body.
const link = (label: string) =>
  `<b><a href="https://example.com/${encodeURIComponent(label)}" target="_blank">${label}</a></b>`
const page = `
  <!doctype html>
  <html lang="ja">
    <head><title>川辺の時計台が百年ぶりに動き出す - GIGAZINE</title></head>
    <body class="no-login">
      <div id="header"><ul><li><a href="/">トップメニュー</a></li><li><a href="/news/">新着一覧</a></li></ul></div>
      <div id="main">
        <div id="article">
          <div class="cntimage">
            <div><time class="yeartime">2026年12月01日 10時00分</time> <span class="yeartime p-category"><a href="/news/C1/">町</a></span></div>
            <h1 class="title">川辺の時計台が百年ぶりに動き出す</h1>
            <p class="preface"></p>
            <a href="/img/1.jpg"><img class="lzsmall" src="https://example.com/1.jpg"></a>
            <p class="preface"><br>川辺に立つ「<b>時計台</b>」の針が、百年ぶりに動き出しました。町の有志が三年かけて歯車を直し、朝の鐘も戻っています。<br><br></p>
            <p class="preface"><br>修理を率いたのは「${link("古時計の会")}」の${link("水野")}氏です。詳しい手順は${link("修理の記録をまとめたページ")}で読めます。<br><br><b>時計台の直し方 - 古時計の会</b><br>${link("https://example.com/clock/how-to-repair")}<br></p>
            <a href="/img/2.jpg"><img class="lzsmall" src="https://example.com/2.jpg"></a>
            <p class="preface"><br>鐘が鳴る様子は次の動画で確かめられます。<br><br>${link("朝の川辺に鐘の音が響く様子を撮った動画")}<br></p>
            <p></p>
            <p class="preface"><br>針は一日に二度だけ止まります。<br>昼と夜に、歯車へ油を差すためです。<br></p>
            <p class="preface"><br>歯車は${link("山あいの工房")}が一枚ずつ削りました。<br> <br><b>歯車の図面</b><br>${link("https://example.com/clock/gear-drawings")}<br><br><b>鐘の図面</b><br>${link("https://example.com/clock/bell-drawings")}<br><br>来年の春には、中を歩ける見学会が開かれます。<br></p>
            <p class="preface"> </p>
          </div>
          <div id="social-bar"><a class="social-button" href="#">お気に入りに設定</a></div>
          <p class="article"><b>・関連記事</b><br>${link("港の灯台が青く塗り替えられた理由")}<br><br>${link("古い橋の下で見つかった手紙")}<br></p>
          <div class="rlcontents-s">
            <p class="preface"><b>・関連コンテンツ</b></p>
            <ul id="rl-list"><li><a href="/news/a/">駅前の噴水が冬に凍らない仕組み</a></li><li><a href="/news/b/">図書館の猫が館長になるまで</a></li></ul>
          </div>
          <ul class="nextprev"><li><a href="/news/next/">&lt;&lt; 次の記事 雪の日だけ開く喫茶店</a></li><li><a href="/news/prev/">前の記事 &gt;&gt; 空き地に現れた迷路</a></li></ul>
        </div>
      </div>
      <div id="footer"><a href="/about/">運営者について</a></div>
    </body>
  </html>`
const gigazineUrl = "https://gigazine.net/news/20261201-clock-tower/"
const zennUrl = "https://zenn.dev/someone/articles/watering"
const zennSentences = [
  "小さな水やり機を作る",
  "旅行の間も鉢植えに水が届くように、小さな水やり機を組み立てました。",
  "部品は五つで、半日あれば動きます。",
  "この手順は屋内の鉢を想定しています。",
  "屋外では雨よけの箱が別に要ります。",
  "配線をつなぐ",
  "最初にポンプと電池をつなぎます。",
  "線の色を合わせると、つなぎ間違いを防げます。",
  "電池の向きを逆にするとポンプが壊れます。",
  "次の表で向きを確かめてください。",
  "端子 線の色",
  "プラス 赤い線",
  "マイナス 黒い線",
  "濡れた手で触らない",
  "作業の前に電池を外す",
  "つなぎ終えたら、コップの水で試します。",
  "水が出れば配線は完成です。",
  "ポンプの説明書と電池の説明書",
  "最後に、水の量を一日あたりコップ一杯に合わせます。",
  "これで三日間の留守を任せられました。"
]
const readZenn = (html: string) => toSentences(extractArticle({ html, sourceUrl: zennUrl }))

describe("extractArticle", () => {
  it("reads every paragraph of a GIGAZINE article once, in order, and stops at the end of the body", () => {
    expect(toSentences(extractArticle({ html: page, sourceUrl: gigazineUrl }))).toEqual([
      "川辺の時計台が百年ぶりに動き出す",
      "2026年12月01日 10時00分 町",
      "川辺に立つ「時計台」の針が、百年ぶりに動き出しました。",
      "町の有志が三年かけて歯車を直し、朝の鐘も戻っています。",
      "修理を率いたのは「古時計の会」の水野氏です。",
      "詳しい手順は修理の記録をまとめたページで読めます。",
      "時計台の直し方 - 古時計の会",
      "鐘が鳴る様子は次の動画で確かめられます。",
      "朝の川辺に鐘の音が響く様子を撮った動画",
      "針は一日に二度だけ止まります。",
      "昼と夜に、歯車へ油を差すためです。",
      "歯車は山あいの工房が一枚ずつ削りました。",
      "歯車の図面",
      "鐘の図面",
      "来年の春には、中を歩ける見学会が開かれます。"
    ])
  })

  it("reads the notes and warnings of a Zenn article once, in their place, and no other aside", () => {
    expect(readZenn(zenn)).toEqual(zennSentences)
  })

  const editLabel = "GitHubで編集を提案"
  const editLink = `<a href="https://github.com/someone/articles/blob/main/articles/watering.md"><svg viewBox="0 0 8 8"><path d="M0 0h8v8z"></path></svg>${editLabel}</a>`
  const swap = (from: string, to: string) => {
    expect(zenn.split(from)).toHaveLength(2)
    return zenn.replace(from, to)
  }

  it("leaves out Zenn's link for editing on GitHub, whether or not the article has notes", () => {
    const plain = zenn.replaceAll('class="msg ', 'class="other ')
    expect(readZenn(zenn)).not.toContain(editLabel)
    expect(readZenn(plain)).not.toContain(editLabel)
    expect(readZenn(plain).at(-1)).toBe("これで三日間の留守を任せられました。")
  })

  it.each([
    [
      "a paragraph of the body",
      '<p class="code-line">最後に、',
      `<p>${editLink}</p><p class="code-line">最後に、`
    ],
    ["a note", '<p class="code-line">屋外では', `<p>${editLink}</p><p class="code-line">屋外では`],
    [
      "plain text of the body",
      '<p class="code-line">最後に、',
      `<p>${editLabel}</p><p class="code-line">最後に、`
    ]
  ])("keeps the same words in %s, once and in their place", (_, from, to) => {
    const next = from.includes("屋外")
      ? "屋外では雨よけの箱が別に要ります。"
      : "最後に、水の量を一日あたりコップ一杯に合わせます。"
    const expected = [...zennSentences]
    expected.splice(expected.indexOf(next), 0, editLabel)
    expect(readZenn(swap(from, to))).toEqual(expected)
  })

  it.each([
    ["to another site", editLink.replace("github.com", "example.com")],
    [
      "to a host that only ends in GitHub's letters",
      editLink.replace("github.com", "notgithub.com")
    ],
    ["with more words", editLink.replace(editLabel, `${editLabel}する方法`)],
    ["that is not a link", `<span>${editLabel}</span>`]
  ])("reads a part after the body %s as AtodeKiku does", (_, part) => {
    const html = swap(editLink, part).replaceAll('class="msg ', 'class="other ')
    expect(extractArticle({ html, sourceUrl: zennUrl })).toEqual(
      extractReadableArticle({ html, sourceUrl: zennUrl })
    )
    expect(readZenn(html).at(-1)).toContain(editLabel)
  })

  it.each([
    ["the same markup on another site", page, "https://example.com/news/clock-tower/"],
    [
      "a host that only ends in the same letters",
      page,
      "https://notgigazine.net/news/clock-tower/"
    ],
    ["a GIGAZINE page without the article container", blog, gigazineUrl],
    ["a Zenn article's markup on another site", zenn, "https://example.com/articles/watering"],
    ["a host that only ends in Zenn's letters", zenn, "https://notzenn.dev/articles/watering"],
    ["a Zenn page without notes", blog, zennUrl],
    [
      "a Zenn page without the body container",
      zenn.replace('class="znc"', 'class="text"'),
      zennUrl
    ],
    ["a blog post", blog, "https://example.com/blog"],
    ["a news article", news, "https://example.com/news"],
    ["a technical article", tech, "https://example.com/tech"]
  ])("extracts %s exactly as AtodeKiku does", (_, html, sourceUrl) => {
    expect(extractArticle({ html, sourceUrl })).toEqual(extractReadableArticle({ html, sourceUrl }))
  })
})
