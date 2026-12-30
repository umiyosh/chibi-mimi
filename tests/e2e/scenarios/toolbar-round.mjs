// What a user does with an article, one after another, with the extension as it is released and its real popup: read,
// follow the mark, click the text, move the seek bar, pause, resume, stop.
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { extractInNode } from "../../../scripts/extract-node.mjs"
import {
  attach,
  builtExtension,
  launch,
  longArticle,
  newProfile,
  offscreen,
  pressToolbarButton,
  recordAudio,
  startProxy
} from "../harness.mjs"
import { marksOn } from "../player.mjs"
import { clickWords, markedAs, url } from "../session.mjs"

/** Waits until `look` gives a value that is neither false nor empty. */
async function waitFor(what, look, seconds = 15) {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await sleep(50)) {
    const seen = await look()
    if (seen) return seen
  }
  throw new Error(`timed out waiting for ${what}`)
}

/** The popup that the toolbar button opens, with the mouse in it. */
async function openPopup(browser, extension, article) {
  await pressToolbarButton(browser, extension, article)
  const { send, evaluate } = await attach(browser.cdp, "/popup.html")
  await waitFor("the popup", () => evaluate(`document.readyState === "complete"`))
  const mouse = (type, x, y) =>
    send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 })
  const boxOf = (selector) =>
    evaluate(`(() => {
      const { left, top, width, height } = document.querySelector("${selector}").getBoundingClientRect()
      return { left, y: top + height / 2, width }
    })()`)
  return {
    text: (selector) => evaluate(`document.querySelector("${selector}").textContent`),
    async click(selector) {
      const { left, y, width } = await boxOf(selector)
      await mouse("mousePressed", left + width / 2, y)
      await mouse("mouseReleased", left + width / 2, y)
    },
    /** Drags the seek bar's thumb to the sentence `index`. */
    async drag(index) {
      const { left, y, width } = await boxOf("#seek")
      const thumb = 16
      const { value, max } = await evaluate(
        `(({ value, max }) => ({ value, max }))(document.querySelector("#seek"))`
      )
      const x = (i) => left + thumb / 2 + (i / max) * (width - thumb)
      await mouse("mousePressed", x(value), y)
      for (let step = 1; step <= 12; step++)
        await mouse("mouseMoved", x(value) + ((x(index) - x(value)) * step) / 12, y)
      await mouse("mouseReleased", x(index), y)
    }
  }
}

export async function toolbarRound() {
  const { sentences } = extractInNode(longArticle(), url("long"))
  const written = sentences.map((it) => it.replace(/\s/g, ""))
  const proxy = await startProxy()
  const extension = builtExtension()
  const browser = await launch({ profile: newProfile(), extension, proxyPort: proxy.port })
  try {
    const article = await browser.context.newPage()
    await article.goto(url("long"))
    const markedIndex = async () => written.indexOf((await marksOn(article)).reading)

    let popup = await openPopup(browser, extension, article)
    assert.equal(await popup.text("#status"), "読みたい記事のタブで押してください。")
    await popup.click("#read")
    const player = await offscreen(browser.cdp)
    await player(recordAudio)
    const clips = () => player("globalThis.__chibiAudio.clips.map((clip) => clip.text)")

    // The mark goes along with the voice.
    await waitFor("the first sentence", async () => (await markedIndex()) === 0, 90)
    assert.match(await popup.text("#status"), /^読み上げ中/)
    await waitFor("the third sentence", async () => (await markedIndex()) === 2)
    assert.deepEqual((await clips()).slice(0, 3), sentences.slice(0, 3))

    // A click on the text.
    const clicked = sentences.indexOf("第30段落の最初の文です。")
    await clickWords(article, "article p:nth-of-type(30)", "第30")
    await markedAs(article, sentences[clicked])
    await waitFor("the voice", async () => (await clips()).at(-1) === sentences[clicked])

    // The seek bar, in the popup opened again.
    popup = await openPopup(browser, extension, article)
    assert.match(await popup.text("#status"), /^読み上げ中/)
    await popup.drag(150)
    const dragged = await waitFor("the seek bar's sentence", async () => {
      const index = await markedIndex()
      return index > 100 && index
    })
    assert.ok(Math.abs(dragged - 150) <= 3, `dragged to 150, reads ${dragged}`)
    await waitFor("the voice", async () => (await clips()).at(-1) === sentences[dragged])

    await popup.click("#pause")
    const position = await waitFor("the pause", async () =>
      /^一時停止中\u3000(\d+) \/ /.exec(await popup.text("#status"))
    )
    const paused = Number(position[1]) - 1
    await markedAs(article, sentences[paused])
    const clock = () => player("globalThis.__chibiAudio.context.currentTime")
    const clockAtPause = await clock()
    const clipsAtPause = (await clips()).length
    await sleep(3000)
    assert.equal(await clock(), clockAtPause, "something sounded while paused")
    assert.equal(await markedIndex(), paused, "the mark moved while paused")

    await popup.click("#pause")
    await waitFor("the next sentence", async () => (await markedIndex()) === paused + 1)
    assert.match(await popup.text("#status"), /^読み上げ中/)
    assert.deepEqual(
      (await clips()).slice(clipsAtPause - 1, clipsAtPause + 1),
      sentences.slice(paused, paused + 2),
      "it did not go on from the sentence where it was paused"
    )

    await popup.click("#stop")
    await markedAs(article, "")
    assert.equal(await popup.text("#status"), "読みたい記事のタブで押してください。")
    const clipsAtStop = (await clips()).length
    await clickWords(article, "article p:nth-of-type(20)", "第20")
    await sleep(1500)
    assert.equal((await clips()).length, clipsAtStop, "a click after the stop started a sentence")
    assert.equal(await markedIndex(), -1)
    return { clicked, dragged, paused, sentencesPlayed: clipsAtStop }
  } finally {
    await browser.close()
    proxy.close()
  }
}
