// An article in three pages, joined into one as page-joining extensions do it, or by the site itself: before the
// reading starts, while it goes on, and while it is paused.
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { closingLines, pagesOf, pagesSentences, pagesTitle } from "../harness.mjs"
import { seek, snapshot, until } from "../player.mjs"
import {
  clickWords,
  markedAs,
  playing,
  readAndPause,
  recordedPlayer,
  session,
  url
} from "../session.mjs"

/**
 * Joins the next page as `way` does it. The first two are what the published sources insert, with their class names:
 * uAutoPagerize 0.4.18 (insertPageElements, createDivider) and AutoPagerize (addPage). `site` is a site that puts the
 * next paragraphs under the ones it shows. `part` is what of the next page is put under the same part of the last one.
 */
const joinNext = (page, { way, part }) =>
  page.evaluate(
    async ([way, part]) => {
      const next = [...document.querySelectorAll("a[rel=next]")].at(-1).href
      const number = new URL(next).searchParams.get("p")
      const loaded = new DOMParser().parseFromString(await (await fetch(next)).text(), "text/html")
      const numbers = [...document.querySelectorAll(".numbers")].at(-1)
      if (way === "site") {
        document.querySelector(".text").append(...loaded.querySelector(".text").children)
        numbers.replaceWith(loaded.querySelector(".numbers"))
        return
      }
      const bar = {
        uAutoPagerize: `<div id="uAutoPagerize-divider-${number}" class="autopagerize_page_info"><div class="autopagerize_page_info_inner"><a href="${next}" class="autopagerize_link">Page: ${number}</a></div></div>`,
        AutoPagerize: `<hr class="autopagerize_page_separator"><p class="autopagerize_page_info">page: <a class="autopagerize_link" href="${next}">${number}</a></p>`
      }[way]
      const added = document.createRange().createContextualFragment(bar)
      if (part !== "article") numbers.replaceWith(loaded.querySelector(".numbers"))
      added.append(document.adoptNode(loaded.querySelector(part)))
      ;[...document.querySelectorAll(part)].at(-1).after(added)
    },
    [way, part]
  )

const total = async (s) => (await snapshot(s.popup)).state.total
const firstOfPage = (number) => 1 + pagesOf.slice(0, number - 1).flat().length
/** The part of the article's page that holds the text of the joined page. */
const pageSelector = ({ way, part }, number) => {
  if (way === "site") return ".text"
  // Between two parts stands the bar, which is a <div> too.
  return part === ".text"
    ? `.text:nth-of-type(${2 * number - 1})`
    : `article:nth-of-type(${number}) .text`
}

/** With `closing`, lines that are read as the end of the article stand below the place where the next page is put. */
const forms = [
  { way: "uAutoPagerize", part: "article", closing: [] },
  { way: "AutoPagerize", part: "article", closing: [] },
  { way: "site", part: "article", closing: [] },
  { way: "uAutoPagerize", part: ".text", closing: closingLines },
  { way: "site", part: ".text", closing: closingLines }
]
const articleOf = ({ closing }) => (closing.length ? "pages-closing" : "pages")
const sentencesOf = ({ closing }) => [...pagesSentences, ...closing]

/** Every page was there when the reading started. */
async function joinedBefore(form) {
  const s = await session()
  try {
    await s.article.goto(url(articleOf(form)))
    for (let i = 0; i < 2; i++) await joinNext(s.article, form)
    await s.article.bringToFront()
    await s.popup.click("#read")
    await until(s.popup, playing, 90_000)
    await s.popup.click("#pause")
    const { state } = await until(
      s.popup,
      (it) => it.state.phase === "paused" && it.state.clickable
    )
    assert.deepEqual([state.title, state.total], [pagesTitle, sentencesOf(form).length])
    // Each sentence of the three pages is there, in its place: a click on it goes to its number.
    for (const [i, sentences] of pagesOf.entries()) {
      for (const [j, sentence] of sentences.entries()) {
        await clickWords(s.article, pageSelector(form, i + 1), sentence)
        const index = firstOfPage(i + 1) + j
        await until(s.popup, (it) => it.state.index === index, 5000)
        await markedAs(s.article, sentence)
      }
    }
    for (const [i, line] of form.closing.entries()) {
      await clickWords(s.article, `.closing:nth-of-type(${i + 1})`, line)
      await until(s.popup, (it) => it.state.index === pagesSentences.length + i, 5000)
    }
  } finally {
    await s.close()
  }
}

/** The pages come one by one, in the middle of a sentence, and the reading goes on through all of them. */
async function joinedMeanwhile(form) {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    await s.article.goto(url(articleOf(form)))
    await s.article.bringToFront()
    await s.popup.click("#read")
    await until(s.popup, (it) => playing(it) && it.state.index === 1, 90_000)
    const totals = [await total(s)]
    for (const page of [2, 3]) {
      const before = (await snapshot(s.popup)).state.index
      await joinNext(s.article, form)
      const { state } = await until(s.popup, (it) => it.state.total > totals.at(-1), 5000)
      assert.ok(state.index - before <= 1, `page ${page} moved the reading`)
      await markedAs(s.article, pagesSentences[(await snapshot(s.popup)).state.index])
      totals.push(state.total)
      assert.equal(await s.popup.getAttribute("#seek", "max"), String(state.total - 1))
    }
    assert.deepEqual(
      totals,
      [2, 3, 4].map((page) => firstOfPage(page) + form.closing.length)
    )
    // One of the ways is heard from start to end, the others where one page goes over into the next.
    const heard = [...sentencesOf(form)]
    if (form !== forms[0]) {
      const { clips } = await evaluate("({ clips: globalThis.__chibiAudio.clips.length })")
      heard.length = 0
      for (const page of [2, 3]) {
        const index = firstOfPage(page)
        await seek(s.popup, index - 1)
        await until(s.popup, (it) => playing(it) && it.state.index === index, 30_000)
        heard.push(...pagesSentences.slice(index - 1, index + 1))
      }
      heard.push(...sentencesOf(form).slice(firstOfPage(3) + 1))
      await evaluate(`globalThis.__chibiAudio.clips.splice(0, ${clips})`)
    }
    const third = firstOfPage(3)
    await until(s.popup, (it) => playing(it) && it.state.index === third, 90_000)
    await markedAs(s.article, pagesSentences[third])
    const { state } = await until(s.popup, (it) => it.state.phase === "ended", 60_000)
    assert.equal(state.failed, 0)
    const { clips, maxActive, gap } = await evaluate(`(() => {
      const { clips, maxActive } = globalThis.__chibiAudio
      const gaps = clips.slice(1).map((it, i) => (it.at - clips[i].at) / 1000 - clips[i].seconds)
      return { clips: clips.map((it) => it.text), maxActive, gap: Math.max(...gaps) }
    })()`)
    assert.deepEqual(clips, heard, "the sentences that sounded")
    assert.equal(maxActive, 1)
    assert.ok(gap < 1, `${gap} s of silence between two sentences`)
    return { totals, longestGapSeconds: gap }
  } finally {
    await s.close()
  }
}

/** A page that comes while the reading is paused starts nothing, and a click on it chooses where to go on. */
async function joinedWhilePaused(form) {
  const s = await session()
  try {
    const evaluate = await recordedPlayer(s)
    await readAndPause(s, articleOf(form))
    const { index } = (await snapshot(s.popup)).state
    const sound = () =>
      evaluate(
        "[globalThis.__chibiAudio.clips.length, globalThis.__chibiAudio.context.currentTime]"
      )
    const atPause = await sound()
    await joinNext(s.article, form)
    await sleep(2000)
    const { state } = await snapshot(s.popup)
    assert.deepEqual([state.phase, state.index], ["paused", index])
    assert.deepEqual(await sound(), atPause, "something sounded during the pause")
    assert.equal(state.total, firstOfPage(3) + form.closing.length)

    const chosen = firstOfPage(2) + 2
    await clickWords(s.article, pageSelector(form, 2), pagesSentences[chosen])
    await until(s.popup, (it) => it.state.phase === "paused" && it.state.index === chosen, 5000)
    await markedAs(s.article, pagesSentences[chosen])
    await s.popup.click("#pause")
    await until(s.popup, (it) => playing(it) && it.state.index === chosen + 1, 30_000)
    const heard = await evaluate("globalThis.__chibiAudio.clips.slice(-2).map((it) => it.text)")
    assert.deepEqual(heard, pagesSentences.slice(chosen, chosen + 2))
  } finally {
    await s.close()
  }
}

export async function joinedPages() {
  const facts = {}
  const failed = []
  for (const form of forms) {
    for (const use of [joinedBefore, joinedMeanwhile, joinedWhilePaused]) {
      const name = `${form.way}, ${form.closing.length} closing lines: ${use.name}`
      try {
        facts[name] = (await use(form)) ?? "ok"
      } catch (error) {
        failed.push(`${name}: ${error.message}`)
      }
    }
  }
  assert.deepEqual(failed, [])
  return facts
}
