// Playback controls on a long article, with what actually played recorded in the offscreen document.
import assert from "node:assert/strict"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { snapshot, until } from "../player.mjs"
import {
  clipsFrom,
  openPopup,
  out,
  playing,
  read,
  recordedPlayer,
  sentencesOf,
  session,
  site,
  status,
  wav
} from "../session.mjs"

export async function longArticleAndControls() {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    const facts = {}

    await read(s, "long")
    await until(s.popup, (snap) => playing(snap) && snap.state.index >= 2, 90_000)
    const before = await snapshot(s.popup)
    facts.total = before.state.total

    await s.popup.close()
    const clipsAtClose = await evaluate("globalThis.__chibiAudio.clips.length")
    await sleep(10_000)
    const clipsWhileClosed = (await evaluate("globalThis.__chibiAudio.clips.length")) - clipsAtClose
    s.popup = await openPopup(s)
    const reopened = await snapshot(s.popup)
    assert.ok(
      clipsWhileClosed > 0 && reopened.state.index > before.state.index,
      "playback stopped while the popup was closed"
    )
    assert.match(await status(s.popup), /読み上げ中/)
    facts.closedPopup = {
      indexBefore: before.state.index,
      sentencesStartedWhileClosed: clipsWhileClosed,
      indexAfterReopen: reopened.state.index
    }

    await s.popup.click("#pause")
    const paused = await until(s.popup, (snap) => snap.state.phase === "paused")
    await s.popup.screenshot({ path: join(out, "popup-paused.png") })
    const clipsAtPause = await evaluate("globalThis.__chibiAudio.clips.length")
    await sleep(35_000)
    const stillPaused = await snapshot(s.popup)
    assert.equal(stillPaused.state.phase, "paused", "the player did not survive a 35 s pause")
    assert.equal(stillPaused.state.index, paused.state.index)
    assert.equal(
      await evaluate("globalThis.__chibiAudio.clips.length"),
      clipsAtPause,
      "a sentence started while paused"
    )
    await s.popup.click("#pause")
    const resumed = await until(
      s.popup,
      (snap) => playing(snap) && snap.state.index > paused.state.index,
      30_000
    )
    facts.pause = { index: paused.state.index, pausedSeconds: 35, resumedTo: resumed.state.index }

    const longClips = await clipsFrom(evaluate)
    // Silence between one sentence ending and the next starting, before the pause: synthesis kept ahead if it is ~0.
    const beforePause = longClips.slice(0, clipsAtPause)
    const gaps = beforePause
      .slice(1)
      .map((clip, i) => (clip.at - (beforePause[i].at + beforePause[i].seconds * 1000)) / 1000)
    facts.longPlayed = {
      sentences: longClips.length,
      seconds: longClips.reduce((sum, c) => sum + c.seconds, 0),
      largestGapSeconds: Math.max(...gaps)
    }
    wav(longClips, join(out, "chrome-long-beginning.wav"))

    // Switching to another article stops the long one; nothing plays on top of it, and the short one plays to its end.
    const clipsBeforeSwitch = await evaluate("globalThis.__chibiAudio.clips.length")
    await read(s, "blog")
    const ended = await until(s.popup, (snap) => snap.state.phase === "ended", 180_000)
    const blogClips = await clipsFrom(evaluate, clipsBeforeSwitch)
    assert.equal(
      await evaluate("globalThis.__chibiAudio.maxActive"),
      1,
      "two sentences played at once"
    )
    const expected = await sentencesOf("blog")
    assert.equal(ended.state.total, expected.length)
    assert.equal(
      blogClips.length,
      expected.length,
      "the blog article was not played sentence by sentence to its end"
    )
    assert.ok(
      blogClips.every((clip) => clip.peak > 0.05),
      "a sentence was silent"
    )
    assert.match(await status(s.popup), /最後まで読み上げました/)
    wav(blogClips, join(out, "chrome-blog.wav"))
    facts.switchAndEnd = {
      sentences: blogClips.length,
      seconds: blogClips.reduce((sum, c) => sum + c.seconds, 0),
      maxPlayingAtOnce: 1
    }

    // Stop while sentences are being synthesized and read ahead: none of them plays afterwards.
    await read(s, "news")
    await s.popup.click("#stop")
    const clipsAtStop = await evaluate("globalThis.__chibiAudio.clips.length")
    await sleep(5000)
    assert.equal(
      await evaluate("globalThis.__chibiAudio.clips.length"),
      clipsAtStop,
      "a sentence played after stop"
    )
    assert.equal((await snapshot(s.popup)).state.phase, "idle")
    await read(s, "news")
    await until(s.popup, playing)
    await s.popup.click("#stop")
    const clipsAtSecondStop = await evaluate("globalThis.__chibiAudio.clips.length")
    await sleep(5000)
    assert.equal(
      await evaluate("globalThis.__chibiAudio.clips.length"),
      clipsAtSecondStop,
      "a read-ahead sentence played after stop"
    )
    facts.stop = {
      duringSynthesis: "no sentence after stop",
      whilePlaying: "no sentence after stop"
    }

    // The extension pages may connect only to Hugging Face: a request elsewhere is refused before it leaves Chrome.
    const refused = await evaluate(`Promise.all([
      fetch(${JSON.stringify(`${site.origin}/fixtures/collect`)}, { method: "POST", body: "本文" }).then(() => "sent", () => "refused"),
      fetch("https://example.com/collect", { method: "POST", body: "本文" }).then(() => "sent", () => "refused"),
    ])`)
    assert.deepEqual(refused, ["refused", "refused"])
    assert.ok(!s.proxy.log.some((e) => e.host === "example.com"))
    facts.cspRefusesOtherHosts = refused
    return facts
  } finally {
    await s.close()
  }
}
