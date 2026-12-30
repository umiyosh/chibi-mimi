// An article whose paragraphs are <div> elements, which the extraction replaces with paragraphs of its own.
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { snapshot, until } from "../player.mjs"
import {
  clickWords,
  dragTo,
  playing,
  readAndPause,
  recordedPlayer,
  sentencesOf,
  session,
  url
} from "../session.mjs"

export async function seekDivArticle() {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    const sentences = await sentencesOf("div")
    const bell = "鐘が鳴りました。"
    const bells = sentences.flatMap((it, i) => (it === bell ? [i] : []))
    assert.equal(
      bells.length,
      4,
      "the article reads the sentence four times, not the advertisement"
    )
    await s.article.goto(url("div"))
    const html = await s.article.content()
    await readAndPause(s, "div")
    assert.equal(await s.popup.textContent("#hint"), "本文をクリックしても移動できます。")

    const wrong = []
    for (const [selector, words, expected] of [
      ["#paragraph", bell, bells[3]],
      ["#plain", "朝は", 1],
      ["#plain", bell, bells[0]],
      ["#lines", "倉庫", bells[0] + 1],
      ["#lines", bell, bells[1]],
      ["#lines", "階段", bells[1] + 1],
      ["#nested", "夕方", bells[1] + 2],
      ["#nested", bell, bells[2]],
      ["#inline", "手順", bells[2] + 1],
      ["#bold", "あり", bells[2] + 1],
      ["#inline", "続き", bells[2] + 2],
      ["#paragraph", "夜は", bells[2] + 3],
      ["#blocks", "帳面", bells[3] + 1],
      ["#inner", "三段", bells[3] + 2],
      ["#blocks", "上の段", bells[3] + 3]
    ]) {
      await clickWords(s.article, selector, words)
      await sleep(300)
      const { index } = (await snapshot(s.popup)).state
      if (index !== expected) wrong.push(`${selector} ${words}: ${index} instead of ${expected}`)
    }
    assert.deepEqual(wrong, [])
    await clickWords(s.article, "#link", "手入れ")
    await sleep(300)
    assert.equal(new URL(s.article.url()).hash, "#paragraph", "the link did not work")
    assert.equal((await snapshot(s.popup)).state.index, bells[3] + 3, "the link moved the reading")
    assert.equal(await s.article.content(), html, "the page was changed")

    await dragTo(s.popup, bells[1])
    await until(s.popup, (it) => it.state.index === bells[1], 5000)
    // The position shows before the sentence is synthesized.
    for (
      let i = 0;
      i < 100 && (await evaluate("globalThis.__chibiAudio.clips.at(-1).text")) !== bell;
      i++
    )
      await sleep(50)
    const clipsAtResume = await evaluate("globalThis.__chibiAudio.clips.length")
    await s.popup.click("#pause")
    await until(s.popup, (it) => playing(it) && it.state.index === bells[1] + 1, 30_000)
    assert.deepEqual(
      await evaluate(
        `globalThis.__chibiAudio.clips.slice(${clipsAtResume - 1}).map((clip) => clip.text)`
      ),
      sentences.slice(bells[1], bells[1] + 2)
    )
    await clickWords(s.article, "#plain", bell)
    await until(s.popup, (it) => playing(it) && it.state.index === bells[0], 5000)
    return { sentences: sentences.length, clicks: 17 }
  } finally {
    await s.close()
  }
}
