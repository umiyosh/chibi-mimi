// The other voice, spoken by the real model: chosen while an article is read, with a popup that closes right after the
// click, and still chosen after Chrome was closed. Then a kept voice that is not there any more.
import assert from "node:assert/strict"
import { join } from "node:path"
import { until } from "../player.mjs"
import {
  clipsFrom,
  openPopup,
  out,
  playing,
  read,
  recordedPlayer,
  sentencesOf,
  session,
  wav
} from "../session.mjs"

const checked = (popup) => popup.locator("#voice input:checked").inputValue()

/** What played: the text and the voice that the worker was asked for, and the pitch and the level that came out. */
async function heard(evaluate) {
  const asked = await evaluate(
    "globalThis.__chibiAudio.clips.map(({ text, voice }) => ({ text, voice }))"
  )
  const clips = await clipsFrom(evaluate)
  return asked.map((it, i) => ({ ...it, ...clips[i], pitch: pitchOf(clips[i]) }))
}

/** The median pitch in Hz of the voiced parts, by autocorrelation. */
function pitchOf({ pcm, sampleRate }) {
  const bytes = Buffer.from(pcm, "base64")
  const samples = Float64Array.from({ length: bytes.length / 2 }, (_, i) =>
    bytes.readInt16LE(i * 2)
  )
  const size = Math.round(sampleRate * 0.04)
  const likeness = (at, lag) => {
    let [both, here, there] = [0, 0, 0]
    for (let i = at; i < at + size; i++) {
      both += samples[i] * samples[i + lag]
      here += samples[i] ** 2
      there += samples[i + lag] ** 2
    }
    return both / Math.sqrt(here * there + 1)
  }
  const pitches = []
  for (let at = 0; at + size * 2 < samples.length; at += size) {
    let best = { lag: 0, score: 0.8 }
    for (let lag = Math.floor(sampleRate / 450); lag < sampleRate / 70; lag++) {
      const score = likeness(at, lag)
      if (score > best.score + 0.02) best = { lag, score }
    }
    if (best.lag) pitches.push(sampleRate / best.lag)
  }
  return median(pitches)
}

const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
const pitchIn = (clips, voice) =>
  Math.round(median(clips.filter((it) => it.voice === voice).map((it) => it.pitch)))

export async function chooseVoice() {
  const sentences = await sentencesOf("blog")
  const first = await session()
  let facts
  try {
    const evaluate = await recordedPlayer(first)
    assert.equal(await checked(first.popup), "mio")
    await read(first, "blog")
    await until(first.popup, (snap) => playing(snap) && snap.state.index === 2, 90_000)
    await first.popup.getByLabel("男性（やまと）").click()
    await first.popup.close()
    first.popup = await openPopup(first)
    assert.equal(await checked(first.popup), "yamato")
    await first.popup.screenshot({ path: join(out, "popup-voice.png") })
    await until(first.popup, (snap) => playing(snap) && snap.state.index === 7)
    await first.popup.click("#stop")

    const clips = await heard(evaluate)
    assert.deepEqual(
      clips.map(({ text }) => text),
      sentences.slice(0, clips.length),
      "a sentence was skipped, repeated or out of order"
    )
    const change = clips.findIndex(({ voice }) => voice === "yamato")
    assert.ok(change === 3 || change === 4, `the voice changed at sentence ${change}`)
    assert.ok(
      clips.every(({ voice }, i) => voice === (i < change ? "mio" : "yamato")),
      "the voices are mixed"
    )
    assert.ok(
      clips.every(({ peak }) => peak > 0.05),
      "a sentence was silent"
    )
    assert.equal(await evaluate("globalThis.__chibiAudio.maxActive"), 1)
    const pitch = { mio: pitchIn(clips, "mio"), yamato: pitchIn(clips, "yamato") }
    assert.ok(pitch.yamato < pitch.mio * 0.8, `the pitches are ${JSON.stringify(pitch)}`)
    wav(clips, join(out, "chrome-voice-change.wav"))
    const { at, seconds } = clips[change - 1]
    facts = { change, pitch, gapSeconds: (clips[change].at - at) / 1000 - seconds }
  } finally {
    await first.close()
  }

  const again = await session({ profile: first.profile })
  try {
    assert.equal(await checked(again.popup), "yamato", "the choice was lost with the browser")
    const evaluate = await recordedPlayer(again)
    const voicesOf = async () => (await heard(evaluate)).map(({ voice }) => voice)
    await read(again, "blog")
    await until(again.popup, playing, 90_000)
    assert.deepEqual(new Set(await voicesOf()), new Set(["yamato"]))
    await again.popup.click("#stop")

    const before = (await voicesOf()).length
    await again.popup.evaluate(() => localStorage.setItem("voice", "someone-else"))
    await again.popup.reload()
    assert.equal(await checked(again.popup), "mio")
    await read(again, "blog")
    await until(again.popup, playing)
    assert.deepEqual(new Set((await voicesOf()).slice(before)), new Set(["mio"]))
    return { ...facts, afterRestart: "yamato", unknownVoice: "mio" }
  } finally {
    await again.close()
  }
}
