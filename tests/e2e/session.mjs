// What the scenarios share: the site and the extension of this run, a browser with both, and what a user does in it.
import assert from "node:assert/strict"
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { extractInNode } from "../../scripts/extract-node.mjs"
import { writeWav } from "../../scripts/wav.mjs"
import { marksOn, until } from "./player.mjs"
import {
  launch,
  newProfile,
  offscreen,
  recordAudio,
  root,
  serveFixtures,
  startProxy,
  testExtension
} from "./harness.mjs"

export const out = join(root, "artifacts", "e2e")
mkdirSync(out, { recursive: true })
export const isModelHost = (host) =>
  host === "huggingface.co" || host.endsWith(".hf.co") || host.endsWith(".huggingface.co")

export const site = await serveFixtures()
const extension = testExtension()
export const url = (name) => `${site.origin}/fixtures/${name}.html`
/** The address the extraction is told: Zenn's for the article in its shape, which only that site's pages are read by. */
export const sourceUrl = (name) =>
  name === "zenn" ? "https://zenn.dev/someone/articles/watering" : url(name)

/** The sentences that the article is read as. */
export async function sentencesOf(name) {
  const page = await fetch(url(name))
  return extractInNode(await page.text(), url(name)).sentences
}

/** A browser with the extension, an article tab and the popup opened as a tab beside it. */
export async function session({ profile = newProfile(), block } = {}) {
  const proxy = await startProxy({ block })
  const browser = await launch({ profile, extension, proxyPort: proxy.port })
  const article = await browser.context.newPage()
  const popup = await openPopup(browser)
  const close = async () => {
    await browser.close()
    proxy.close()
  }
  return { ...browser, profile, proxy, article, popup, close }
}

export async function openPopup(browser) {
  const popup = await browser.context.newPage()
  await popup.setViewportSize({ width: 300, height: 320 })
  await popup.goto(`chrome-extension://${extension.id}/popup.html`)
  return popup
}

/** The player as the popup would create it, so that the recorder is in place before the first sentence. */
export async function recordedPlayer(s) {
  await s.popup.evaluate(() =>
    chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["AUDIO_PLAYBACK", "WORKERS", "DOM_PARSER"],
      justification: "test"
    })
  )
  const evaluate = await offscreen(s.cdp)
  await evaluate(recordAudio)
  return evaluate
}

/** Clicks the popup's read button with `name` showing in the active tab. */
export async function read(s, name) {
  if (name.startsWith("chrome://")) await s.article.goto(name)
  else await s.article.goto(url(name))
  await s.article.bringToFront()
  await s.popup.click("#read")
}

export const playing = (snap) => snap.state.phase === "playing"

/** Starts the reading and stops it for the time being, so that only what the scenario does moves it. */
export async function readAndPause(s, name) {
  await read(s, name)
  await until(s.popup, playing, 90_000)
  await s.popup.click("#pause")
  await until(s.popup, (it) => it.state.phase === "paused")
}

export const status = (popup) => popup.textContent("#status")

export const wav = (clips, path) =>
  writeWav(
    path,
    clips.map((clip) => Buffer.from(clip.pcm, "base64")),
    clips[0].sampleRate
  )

export const clipsFrom = (evaluate, from = 0) =>
  evaluate(`globalThis.__chibiAudio.clips.slice(${from}).map(({ at, seconds, sampleRate, peak, samples }) => {
    const pcm = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)));
    let text = ""; const bytes = new Uint8Array(pcm.buffer);
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { at, seconds, sampleRate, peak, pcm: btoa(text) };
  })`)

/** The middle of the first character of `words` in the element, scrolled into view. */
export const pointOf = (page, selector, words) =>
  page.evaluate(
    ([selector, words]) => {
      const element = document.querySelector(selector)
      element.scrollIntoView({ block: "center" })
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const at = walker.currentNode.data.indexOf(words)
        if (at < 0) continue
        const range = document.createRange()
        range.setStart(walker.currentNode, at)
        range.setEnd(walker.currentNode, at + 1)
        const box = range.getBoundingClientRect()
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      }
      throw new Error(`no "${words}" in ${selector}`)
    },
    [selector, words]
  )

export async function clickWords(page, selector, words, options) {
  await page.bringToFront()
  const { x, y } = await pointOf(page, selector, words)
  await page.mouse.click(x, y, options)
}

/** Drags the seek bar's thumb with the mouse to the sentence `index`. */
export async function dragTo(popup, index) {
  await popup.bringToFront()
  const box = await popup.locator("#seek").boundingBox()
  const { value, max } = await popup
    .locator("#seek")
    .evaluate((bar) => ({ value: Number(bar.value), max: Number(bar.max) }))
  const thumb = 16
  const x = (i) => box.x + thumb / 2 + (i / max) * (box.width - thumb)
  await popup.mouse.move(x(value), box.y + box.height / 2)
  await popup.mouse.down()
  await popup.mouse.move(x(index), box.y + box.height / 2, { steps: 12 })
  await popup.mouse.up()
}

/** Waits until the mark is on `text`, and nothing else is marked. */
export async function markedAs(page, reading, next = "") {
  const expected = { reading: reading.replace(/\s/g, ""), next: next.replace(/\s/g, "") }
  let marks
  for (let i = 0; i < 60; i++) {
    marks = await marksOn(page)
    if (marks.reading === expected.reading && marks.next === expected.next) return
    await sleep(50)
  }
  assert.deepEqual(marks, expected)
}

/** Whether all of the marked text is on the screen, with nothing over it. */
export const markIsInView = (page) =>
  page.evaluate(() => {
    const ranges = [...CSS.highlights.get("chibi-mimi-reading")]
    return (
      ranges.length > 0 &&
      ranges.every((range) => {
        const parent = range.startContainer.parentElement
        return [...range.getClientRects()].every(
          (box) =>
            document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === parent
        )
      })
    )
  })
