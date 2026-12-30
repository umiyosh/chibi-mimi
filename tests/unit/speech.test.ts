// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { extractReadableArticle } from "../../vendor/atodekiku/src/entities/article/import/articleImport"
import { maxSentenceLength, toSentences } from "../../src/speech"

const html = `
  <!doctype html>
  <html lang="ja">
    <head><title>サイト名 | 記事</title></head>
    <body>
      <nav>ホーム / ランキング / ログイン</nav>
      <aside class="ad">広告: 今だけ半額セール</aside>
      <article>
        <h1>ちびみみで記事を聴く</h1>
        <p>最初の段落です。<a href="https://example.com/docs">公式の説明</a>も読みます。</p>
        <h2>表の読み方</h2>
        <table>
          <thead><tr><th>項目</th><th>値</th></tr></thead>
          <tbody><tr><td>速度</td><td>速い</td></tr></tbody>
        </table>
        <ul><li>一つ目の項目</li><li>二つ目の項目</li></ul>
        <p><img src="/hero.png" alt="図">図の後の文です！続く文ですか？</p>
        <pre><code>const ignored = true;</code></pre>
        <p>${"長い文章が続きます、".repeat(30)}おわり。</p>
      </article>
      <footer>運営会社のフッター</footer>
    </body>
  </html>`

const sentences = toSentences(
  extractReadableArticle({ html, sourceUrl: "https://example.com/post" })
)

describe("toSentences", () => {
  it("reads the title first and then the body in order", () => {
    expect(sentences.slice(0, 9)).toEqual([
      "ちびみみで記事を聴く",
      "最初の段落です。",
      "公式の説明も読みます。",
      "表の読み方",
      "項目 値",
      "速度 速い",
      "一つ目の項目",
      "二つ目の項目",
      "図の後の文です！"
    ])
    expect(sentences[9]).toBe("続く文ですか？")
  })

  it("leaves out navigation, ads, footers, code, image addresses and link targets", () => {
    const all = sentences.join("\n")
    for (const absent of [
      "ホーム",
      "広告",
      "フッター",
      "const",
      "hero.png",
      "https://",
      "|",
      "---"
    ]) {
      expect(all).not.toContain(absent)
    }
  })

  it("splits a long sentence at commas without losing text", () => {
    const long = sentences.slice(10)
    expect(long.length).toBeGreaterThan(1)
    expect(long.every((sentence) => sentence.length <= maxSentenceLength)).toBe(true)
    expect(long.join("")).toBe(`${"長い文章が続きます、".repeat(30)}おわり。`)
  })
})
