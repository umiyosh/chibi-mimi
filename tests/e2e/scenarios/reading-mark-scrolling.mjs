// The page scrolls along with the mark, but only for someone who is looking at it.
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { extractInNode } from "../../../scripts/extract-node.mjs"
import { longArticle } from "../harness.mjs"
import { seek, until } from "../player.mjs"
import { markIsInView, markedAs, playing, read, session, url } from "../session.mjs"

export async function readingMarkScrolling() {
  const s = await session()
  try {
    const sentences = extractInNode(longArticle(), url("long")).sentences
    const facts = {}
    await s.article.setViewportSize({ width: 1000, height: 700 })
    for (const [layout, css] of [
      ["window", ""],
      [
        "inner scroller",
        "html, body { height: 100%; margin: 0; overflow: hidden } article { height: 100vh; overflow-y: auto }"
      ]
    ]) {
      await read(s, "long")
      await until(s.popup, playing, 90_000)
      await s.popup.click("#pause")
      await s.article.bringToFront()
      // A smooth page, and a banner over the bottom of it: neither may leave the mark out of sight.
      await s.article.addStyleTag({
        content: `${css} * { scroll-behavior: smooth } #banner { position: fixed; inset: auto 0 0; height: 120px; background: silver }`
      })
      await s.article.evaluate(() =>
        document.body.insertAdjacentHTML("beforeend", '<div id="banner"></div>')
      )
      const position = () =>
        s.article.evaluate(() => scrollY + document.querySelector("article").scrollTop)
      const wheel = async (y) => {
        await s.article.mouse.move(300, 200)
        await s.article.mouse.wheel(0, y)
        await sleep(600)
      }
      await seek(s.popup, 0)
      await markedAs(s.article, sentences[0])
      let scrolls = 0
      let last = await position()
      for (let index = 1; index <= 60; index++) {
        await seek(s.popup, index)
        await markedAs(s.article, sentences[index])
        assert.ok(await markIsInView(s.article), `${layout}: sentence ${index} is out of sight`)
        const now = await position()
        if (now !== last) scrolls += 1
        last = now
      }
      assert.ok(
        scrolls >= 1 && scrolls <= 12,
        `${layout}: scrolled ${scrolls} times in 60 sentences`
      )

      await wheel(2000)
      const away = await position()
      assert.ok(away > last, `${layout}: the wheel did not scroll`)
      for (const index of [61, 62, 5]) {
        await seek(s.popup, index)
        await markedAs(s.article, sentences[index])
        assert.equal(
          await position(),
          away,
          `${layout}: the page moved away from where the user is`
        )
      }
      await wheel(-20_000)
      assert.ok(await markIsInView(s.article))
      await seek(s.popup, 120)
      await markedAs(s.article, sentences[120])
      assert.ok(await markIsInView(s.article), `${layout}: the page did not follow again`)
      facts[layout] = { scrollsIn60Sentences: scrolls }
    }
    return facts
  } finally {
    await s.close()
  }
}
