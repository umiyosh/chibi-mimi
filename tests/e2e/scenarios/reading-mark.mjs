// The mark on the sentence being read: it is on what sounds, and goes when the reading does.
import assert from "node:assert/strict"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { marksOn, seek, snapshot, until } from "../player.mjs"
import {
  clickWords,
  dragTo,
  markedAs,
  out,
  playing,
  read,
  recordedPlayer,
  sentencesOf,
  session,
  url
} from "../session.mjs"

export async function readingMark() {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    const sentences = await sentencesOf("seek")
    await s.article.goto(url("seek"))
    const html = await s.article.content()
    await read(s, "seek")
    await until(s.popup, playing, 90_000)
    const seen = new Set()
    for (const deadline = Date.now() + 8000; Date.now() < deadline; await sleep(50)) {
      const before = (await snapshot(s.popup)).state.index
      const { reading } = await marksOn(s.article)
      const sounding = await evaluate("globalThis.__chibiAudio.clips.at(-1).text")
      // The three are asked one after another, so they are compared only when the sentence did not change meanwhile.
      if ((await snapshot(s.popup)).state.index !== before || sounding !== sentences[before])
        continue
      assert.equal(
        reading,
        sentences[before].replace(/\s/g, ""),
        "the mark is on another sentence than the one that sounds"
      )
      seen.add(before)
    }
    assert.ok(seen.size >= 2, `saw only sentences ${[...seen].join()}`)

    await s.popup.click("#pause")
    const paused = await until(s.popup, (it) => it.state.phase === "paused")
    await markedAs(s.article, sentences[paused.state.index])
    const style = await s.article.evaluate(() => {
      const { backgroundColor, color, textDecorationLine } = getComputedStyle(
        document.querySelector("#anchor"),
        "::highlight(chibi-mimi-reading)"
      )
      return { backgroundColor, color, textDecorationLine }
    })
    assert.deepEqual(style, {
      backgroundColor: "rgb(169, 198, 255)",
      color: "rgb(11, 31, 77)",
      textDecorationLine: "underline"
    })

    const link = sentences.findIndex((it) => it.includes("手入れの記録"))
    await dragTo(s.popup, link)
    await markedAs(s.article, sentences[link])
    await s.article.bringToFront()
    await s.article.screenshot({ path: join(out, "mark-light.png") })
    await s.article.addStyleTag({
      content: "html { background: #121212; color: #e8e8e8 } a { color: #8ab4f8 }"
    })
    await s.article.screenshot({ path: join(out, "mark-dark.png") })
    await s.article.evaluate(() => document.querySelector("head style:last-of-type").remove())
    await clickWords(s.article, "#night", "船は")
    await markedAs(s.article, "船は光を頼りに港へ帰ります。")
    assert.equal(await s.article.content(), html, "the page was changed")
    await s.popup.click("#pause")
    await until(s.popup, playing)
    await markedAs(s.article, "船は光を頼りに港へ帰ります。")

    // Sentences that the page does not show.
    await s.popup.click("#pause")
    await s.article.evaluate(() => {
      document.querySelector("#heading").style.display = "none"
    })
    await seek(s.popup, sentences.indexOf("昼の仕事"))
    await markedAs(s.article, sentences[sentences.indexOf("昼の仕事") - 1])
    await s.article.evaluate(() => {
      document.querySelector("h1").style.visibility = "hidden"
    })
    await seek(s.popup, 0)
    await markedAs(s.article, "", sentences[1])
    await s.article.screenshot({ path: join(out, "mark-next.png") })

    await s.popup.click("#stop")
    await markedAs(s.article, "")

    // Read to the end, and then another tab's article instead of this one.
    await read(s, "seek")
    await until(s.popup, playing)
    await seek(s.popup, sentences.length - 1)
    await markedAs(s.article, sentences.at(-1))
    await until(s.popup, (it) => it.state.phase === "ended", 30_000)
    await markedAs(s.article, "")
    await read(s, "seek")
    await until(s.popup, playing)
    await markedAs(s.article, sentences[0])
    const old = s.article
    s.article = await s.context.newPage()
    await read(s, "blog")
    await markedAs(old, "")
    await until(s.popup, (it) => playing(it) && it.state.title !== sentences[0])
    assert.notEqual((await marksOn(s.article)).reading, "")
    return { sentencesSeenPlaying: [...seen], style }
  } finally {
    await s.close()
  }
}
