// Clicks that must not move the reading, and what is left in a tab whose article is no longer read.
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { snapshot, until } from "../player.mjs"
import {
  clickWords,
  playing,
  pointOf,
  read,
  readAndPause,
  recordedPlayer,
  sentencesOf,
  session
} from "../session.mjs"

export async function seekPageOperations() {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    const sentences = await sentencesOf("seek")
    const bell = "鐘が鳴りました。"
    const bells = sentences.flatMap((it, i) => (it === bell ? [i] : []))
    assert.equal(
      bells.length,
      3,
      "the article reads the sentence three times, not the advertisement, the code or the sidebar"
    )
    const index = async () => (await snapshot(s.popup)).state.index
    const facts = { sentences }
    await readAndPause(s, "seek")

    for (const [selector, expected] of [
      ["#night", bells[2]],
      ["#morning", bells[0]],
      ["#noon", bells[1]]
    ]) {
      await clickWords(s.article, selector, bell)
      await until(s.popup, (it) => it.state.index === expected, 5000)
    }
    await clickWords(s.article, "#strong", "磨き")
    await until(s.popup, (it) => it.state.index === sentences.indexOf("昼には窓を磨きます。"), 5000)
    await clickWords(s.article, "#heading", "昼の")
    const heading = sentences.indexOf("昼の仕事")
    await until(s.popup, (it) => it.state.index === heading, 5000)

    const stays = async (what, act) => {
      await act()
      await sleep(300)
      assert.equal(await index(), heading, `${what} moved the reading`)
    }
    for (const selector of ["#ad", "#code", "#side p"])
      await stays(selector, () => clickWords(s.article, selector, bell))
    await stays("the footer", () => clickWords(s.article, "footer", "みなと"))
    await stays("the margin", async () => {
      const { y } = await pointOf(s.article, "#night", "夜に")
      await s.article.mouse.click(5, y)
    })
    await stays("selecting text", async () => {
      const from = await pointOf(s.article, "#night", "灯り")
      const to = await pointOf(s.article, "#night", "照ら")
      await s.article.mouse.move(from.x - 7, from.y)
      await s.article.mouse.down()
      await s.article.mouse.move(to.x - 7, to.y, { steps: 5 })
      await s.article.mouse.up()
    })
    facts.selected = await s.article.evaluate(() => String(getSelection()))
    assert.equal(facts.selected, "灯りが海を")
    await stays("a link in the page", () => clickWords(s.article, "#anchor", "手入れ"))
    assert.equal(new URL(s.article.url()).hash, "#notes", "the link did not work")

    // After a stop, the same click does nothing, and the page is as it was.
    await s.popup.click("#stop")
    const clips = () => evaluate("globalThis.__chibiAudio.clips.length")
    const atStop = await clips()
    await clickWords(s.article, "#night", bell)
    await sleep(1500)
    assert.equal((await snapshot(s.popup)).state.phase, "idle")
    assert.equal(await clips(), atStop, "a click after the stop started a sentence")

    // Another tab's article takes over: the old tab's clicks do nothing, the new one's move it.
    await read(s, "seek")
    await until(s.popup, playing)
    const old = s.article
    s.article = await s.context.newPage()
    await read(s, "long")
    await until(s.popup, (it) => playing(it) && it.state.title.startsWith("長い記事"))
    await s.popup.click("#pause")
    const before = await index()
    await clickWords(old, "#night", bell)
    await sleep(500)
    assert.equal(await index(), before, "a click in the old tab moved the new article")
    await clickWords(s.article, "article p:nth-of-type(40)", "第40")
    await until(s.popup, (it) => it.state.index === 1 + 39 * 3, 5000)

    // A link to another page works, and the reading goes on without the page.
    await read(s, "seek")
    await until(s.popup, (it) => playing(it) && it.state.clickable)
    await clickWords(s.article, "#away", "散歩")
    await s.article.waitForURL("**/blog.html")
    const left = await until(s.popup, (it) => playing(it) && !it.state.clickable, 5000)
    await until(s.popup, (it) => playing(it) && it.state.index > left.state.index, 15_000)
    assert.equal(await s.popup.textContent("#hint"), "")
    await s.article.goBack({ waitUntil: "commit" })
    const atReturn = await index()
    await clickWords(s.article, "#notes", "明日も")
    await sleep(500)
    assert.ok(
      (await index()) <= atReturn + 1,
      "a page from the back button still moved the reading"
    )
    assert.equal(
      await evaluate("globalThis.__chibiAudio.maxActive"),
      1,
      "two sentences sounded at once"
    )
    return facts
  } finally {
    await s.close()
  }
}
