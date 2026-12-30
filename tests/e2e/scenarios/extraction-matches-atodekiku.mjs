// The extraction matches AtodeKiku's on the same input, and the page as Chrome shows it gives the same article as
// its HTML source, which is what AtodeKiku fetches.
import assert from "node:assert/strict"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { extractInNode, extractorBundle } from "../../../scripts/extract-node.mjs"
import { longArticle } from "../harness.mjs"
import { out, session, sourceUrl, url } from "../session.mjs"

export async function extractionMatchesAtodekiku() {
  const articles = ["blog", "news", "tech"]
  const s = await session()
  try {
    const results = {}
    for (const name of [...articles, "zenn", "long"]) {
      const source = name === "long" ? longArticle() : await (await fetch(url(name))).text()
      await s.article.goto(url(name))
      const rendered = await s.article.evaluate(() => document.documentElement.outerHTML)
      await s.article.addScriptTag({ content: extractorBundle })
      const inChrome = await s.article.evaluate(
        ({ html, href }) => globalThis.__extract(html, href),
        { html: rendered, href: sourceUrl(name) }
      )
      const inNode = extractInNode(source, sourceUrl(name))
      assert.deepEqual(
        inChrome,
        inNode,
        `${name}: Chrome on the shown page and jsdom on the source differ`
      )
      for (const absent of [
        "人気の記事",
        "スポンサー",
        "プライバシーポリシー",
        "関連記事",
        "ログイン",
        "広告",
        "この記事を書いた人",
        "フッター"
      ]) {
        assert.ok(!inChrome.sentences.join("").includes(absent), `${name}: reads "${absent}"`)
      }
      results[name] = {
        title: inChrome.title,
        sentences: inChrome.sentences.length,
        characters: inChrome.body.length
      }
      writeFileSync(join(out, `extracted-${name}.json`), JSON.stringify(inChrome, null, 2))
    }
    return { results }
  } finally {
    await s.close()
  }
}
