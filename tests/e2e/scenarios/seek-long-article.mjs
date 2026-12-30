// Moving the reading by clicks on a long article and with the seek bar: what sounds is what the popup shows.
import assert from "node:assert/strict"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { extractInNode } from "../../../scripts/extract-node.mjs"
import { longArticle } from "../harness.mjs"
import { snapshot, until } from "../player.mjs"
import {
  clickWords,
  dragTo,
  openPopup,
  out,
  playing,
  read,
  recordedPlayer,
  session,
  status,
  url
} from "../session.mjs"

export async function seekLongArticle() {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    const sentences = extractInNode(longArticle(), url("long")).sentences
    const lastText = () => evaluate("globalThis.__chibiAudio.clips.at(-1).text")
    const sounds = async (test, what) => {
      const snap = await until(s.popup, (it) => test(it.state), 15_000)
      for (
        let i = 0;
        i < 50 && (await lastText()) !== sentences[(await snapshot(s.popup)).state.index];
        i++
      )
        await sleep(50)
      const { state } = await snapshot(s.popup)
      assert.equal(
        await lastText(),
        sentences[state.index],
        `${what}: another sentence sounds than the popup shows`
      )
      assert.ok(
        (await status(s.popup)).includes(`${state.index + 1} / ${state.total} 文`),
        `${what}: the popup's text differs`
      )
      assert.equal(
        await s.popup.locator("#seek").inputValue(),
        String(state.index),
        `${what}: the seek bar differs`
      )
      return snap.state.index
    }
    const facts = { total: sentences.length }
    await read(s, "long")
    await until(s.popup, playing, 90_000)
    assert.equal(await s.popup.textContent("#hint"), "本文をクリックしても移動できます。")

    const sentence = "第50段落はここで終わります。"
    const target = sentences.indexOf(sentence)
    const clickedAt = Date.now()
    await clickWords(s.article, "article p:nth-of-type(50)", "ここで")
    facts.clickForward = await sounds((it) => it.index >= target, "click forward")
    assert.equal(facts.clickForward, target)
    facts.clickToSoundMs =
      (await evaluate(
        `globalThis.__chibiAudio.clips.find((clip) => clip.text === ${JSON.stringify(sentence)}).at`
      )) - clickedAt
    await clickWords(s.article, "article p:nth-of-type(5)", "第5")
    facts.clickBack = await sounds((it) => it.index < target, "click back")
    assert.equal(facts.clickBack, sentences.indexOf("第5段落の最初の文です。"))

    await dragTo(s.popup, 150)
    facts.dragForward = await sounds((it) => it.index > 100, "drag forward")
    assert.ok(Math.abs(facts.dragForward - 150) <= 3, `dragged to 150, reads ${facts.dragForward}`)
    await s.popup.screenshot({ path: join(out, "popup-seek.png") })
    await dragTo(s.popup, 30)
    facts.dragBack = await sounds((it) => it.index < 100, "drag back")
    assert.ok(Math.abs(facts.dragBack - 30) <= 3, `dragged to 30, reads ${facts.dragBack}`)

    // One after another, faster than the sentences are synthesized: only the last one may be heard in the end.
    for (const paragraph of [60, 10, 45, 20, 55, 35])
      await clickWords(s.article, `article p:nth-of-type(${paragraph})`, "この段落")
    const last = sentences.indexOf("第35段落の最初の文です。") + 1
    facts.manyClicks = await sounds((it) => it.index >= last, "many clicks")
    assert.equal(facts.manyClicks, last)
    const clipsNow = await evaluate("globalThis.__chibiAudio.clips.length")
    await until(s.popup, (it) => it.state.index >= last + 2, 30_000)
    const following = await evaluate(
      `globalThis.__chibiAudio.clips.slice(${clipsNow - 1}).map((clip) => clip.text)`
    )
    assert.deepEqual(
      following,
      sentences.slice(last, last + following.length),
      "an older move came back"
    )

    await s.popup.close()
    s.popup = await openPopup(s)
    facts.reopened = await sounds(() => true, "reopened popup")
    await s.popup.focus("#seek")
    await s.popup.click("#pause")
    const paused = (await until(s.popup, (it) => it.state.phase === "paused")).state.index
    await s.popup.focus("#seek")
    await s.popup.keyboard.press("ArrowRight")
    await until(s.popup, (it) => it.state.phase === "paused" && it.state.index === paused + 1)
    await s.popup.keyboard.press("ArrowLeft")
    await until(s.popup, (it) => it.state.phase === "paused" && it.state.index === paused)

    // Moves while paused: the audio clock stands still, and the sentence chosen last is the one heard on resume.
    await dragTo(s.popup, 120)
    await until(s.popup, (it) => it.state.phase === "paused" && it.state.index > 100)
    const clock = await evaluate("globalThis.__chibiAudio.context.currentTime")
    await clickWords(s.article, "article p:nth-of-type(12)", "第12")
    const chosen = sentences.indexOf("第12段落の最初の文です。")
    await until(s.popup, (it) => it.state.phase === "paused" && it.state.index === chosen)
    await s.popup.screenshot({ path: join(out, "popup-seek-paused.png") })
    await sleep(3000)
    assert.equal(
      await evaluate("globalThis.__chibiAudio.context.currentTime"),
      clock,
      "something sounded while paused"
    )
    assert.equal(await lastText(), sentences[chosen])
    const clipsAtResume = await evaluate("globalThis.__chibiAudio.clips.length")
    await s.popup.click("#pause")
    await until(s.popup, (it) => playing(it) && it.state.index === chosen + 1, 15_000)
    assert.deepEqual(
      await evaluate(
        `globalThis.__chibiAudio.clips.slice(${clipsAtResume - 1}).map((clip) => clip.text)`
      ),
      sentences.slice(chosen, chosen + 2)
    )
    facts.pausedMove = chosen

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
