// @vitest-environment jsdom
// The next page, joined to the article's page while the first one is read.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  click,
  clickText,
  finishAll,
  finishSentence,
  good,
  openPopup,
  openTab,
  other,
  read,
  releaseAnswers,
  seekBar,
  settle,
  shown,
  stage
} from "./support/stage"

beforeEach(async () => {
  vi.useFakeTimers()
  await openPopup()
})
afterEach(() => {
  vi.useRealTimers()
})

const second = [
  "二日目の朝、時計台の前に長い列ができました。",
  "最初の客は、隣の町から来た親子でした。"
]
const third = ["三日目には、鐘を鳴らす係が決まりました。", "係は、町の学校の生徒が順番に務めます。"]
const marked = () => [...stage.highlights.get("chibi-mimi-reading")!].map(String).join("")

/** Puts a page with the article's title under the one that is there, as AutoPagerize does. */
const join = (sentences: string[], number = 2) => {
  const last = [...stage.tab.querySelectorAll("article")].at(-1)!
  last.insertAdjacentHTML(
    "afterend",
    `<hr class="autopagerize_page_separator"><p class="autopagerize_page_info">page: <a>${number}</a></p>
     <article><h1>${good[0]}</h1>${sentences.map((it) => `<p>${it}</p>`).join("")}</article>`
  )
  return [...stage.tab.querySelectorAll("article")].at(-1)!
}
/** Until the page's text is looked at again and the player has answered. */
const noticed = async () => {
  await vi.advanceTimersByTimeAsync(350)
  await settle()
}

describe("a page that is joined to the article while it is read", () => {
  it("is read after the first one, without a break in the sentence that sounds", async () => {
    await read(good)
    await finishSentence()
    const sounding = stage.sounding
    join(second)
    await noticed()
    expect(stage.sounding).toBe(sounding)
    expect(marked()).toBe(good[1])
    expect(shown("status")).toBe("読み上げ中\u30002 / 7 文")
    expect(seekBar().max).toBe("6")
    join(third, 3)
    await noticed()
    expect(shown("status")).toBe("読み上げ中\u30002 / 9 文")

    await finishAll()
    expect(stage.played).toEqual([...good, ...second, ...third])
    expect(shown("status")).toBe("最後まで読み上げました（9 文）。")
  })

  it("is marked while it is read, and a click on it moves the reading there", async () => {
    await read(good)
    const page = join(second)
    await noticed()
    await clickText(stage.tab, page.querySelectorAll("p")[1]!, 3)
    expect(stage.sounding?.buffer?.text).toBe(second[1])
    expect(marked()).toBe(second[1])
    // And back to the first page.
    await clickText(stage.tab, stage.tab.querySelectorAll("article p")[1]!, 3)
    expect(marked()).toBe(good[2])
  })

  it("starts nothing while the reading is paused", async () => {
    await read(good)
    await click("pause")
    const played = [...stage.played]
    join(second)
    await noticed()
    expect(shown("status")).toBe("一時停止中\u30001 / 7 文")
    expect(stage.played).toEqual(played)
  })

  it("is found also when it came before the reading was ready", async () => {
    stage.heldResumes = []
    await read(good)
    join(second)
    await noticed()
    expect(stage.sounding).toBeNull()
    stage.heldResumes.shift()!()
    stage.heldResumes = null
    await settle()
    await noticed()
    expect(shown("status")).toBe("読み上げ中\u30001 / 7 文")
  })

  it("is found when it comes while the player is still busy with the page before", async () => {
    await read(good)
    join(second)
    await settle()
    // Not the async form, which would let the player answer before the third page comes.
    vi.advanceTimersByTime(300)
    join(third, 3)
    await noticed()
    await noticed()
    expect(shown("status")).toBe("読み上げ中\u30001 / 9 文")
  })

  it("is left alone after a stop, and when another article is read", async () => {
    await read(good)
    await click("stop")
    join(second)
    await noticed()
    expect(shown("status")).toBe("読みたい記事のタブで押してください。")

    await read(good)
    const old = stage.tab
    openTab(other)
    await click("read")
    old.querySelector("article")!.insertAdjacentHTML("beforeend", `<p>${second.join("")}</p>`)
    await noticed()
    expect(shown("status")).toBe("読み上げ中\u30001 / 3 文")
  })

  it("is not looked for in a clock, nor in what is put above the sentences", async () => {
    const sent = vi.spyOn(chrome.runtime, "sendMessage")
    await read(good)
    await noticed()
    sent.mockClear()
    stage.tab.body.insertAdjacentHTML("beforeend", "<div>ただいま 12:34:56</div>")
    stage.tab
      .querySelector("article")!
      .insertAdjacentHTML("afterbegin", `<p>${second.join("")}</p>`)
    await noticed()
    expect(sent).not.toHaveBeenCalled()
    expect(shown("status")).toBe("読み上げ中\u30001 / 5 文")
  })
})

describe("a page that is joined above a line that ends the article", () => {
  const closing = "Copyright © Misaki News, Inc. All Rights Reserved."
  const article = [...good, closing]
  const text = (sentences: string[]) =>
    `<div class="text">${sentences.map((it) => `<p>${it}</p>`).join("")}</div>`
  /** The article's text in a part of its own, with the line under it. */
  const open = async () => {
    openTab(article)
    const page = stage.tab.querySelector("article")!
    page.innerHTML = `<h1>${good[0]}</h1>${text(good.slice(1))}<p class="rights">${closing}</p>`
    await click("read")
  }
  const joinText = async (sentences: string[], number = 2) => {
    const parts = stage.tab.querySelectorAll(".text")
    parts[parts.length - 1]!.insertAdjacentHTML(
      "afterend",
      `<div class="autopagerize_page_info">Page: ${number}</div>${text(sentences)}`
    )
    await noticed()
  }

  it("is read before that line, and the line keeps its place on the page", async () => {
    await open()
    await finishSentence()
    const sounding = stage.sounding
    await joinText(second)
    expect(stage.sounding).toBe(sounding)
    expect(shown("status")).toBe("読み上げ中\u30002 / 8 文")
    await joinText(third, 3)
    expect(shown("status")).toBe("読み上げ中\u30002 / 10 文")

    const line = stage.tab.querySelector(".rights")!
    await clickText(stage.tab, line, 3)
    expect(shown("status")).toBe("読み上げ中\u300010 / 10 文")
    expect(marked()).toBe(closing)
    await clickText(stage.tab, stage.tab.querySelectorAll(".text p")[4]!, 3)
    expect(marked()).toBe(second[0])
    const before = stage.played.length - 1
    await finishAll()
    expect(stage.played.slice(before)).toEqual([...second, ...third, closing])
  })

  it("is read in order when the line was synthesized already", async () => {
    await open()
    for (let i = 1; i < good.length; i++) await finishSentence()
    expect(marked()).toBe(good.at(-1))
    await joinText(second)
    await finishAll()
    expect(stage.played).toEqual([...good, ...second, closing])
  })

  it("is read in order when the line was being synthesized", async () => {
    await open()
    await finishSentence()
    await finishSentence()
    stage.heldAnswers = []
    await finishSentence()
    expect(stage.asked.at(-1)).toBe(closing)
    await joinText(second)
    await releaseAnswers()
    stage.heldAnswers = null
    await finishAll()
    expect(stage.played).toEqual([...good, ...second, closing])
    expect(stage.asked.filter((it) => it === closing)).toHaveLength(1)
  })

  it("is read after the line that sounds, when the reading has come to it", async () => {
    await open()
    for (const _ of good) await finishSentence()
    const sounding = stage.sounding
    expect(marked()).toBe(closing)
    await joinText(second)
    expect(stage.sounding).toBe(sounding)
    expect(marked()).toBe(closing)
    await finishAll()
    expect(stage.played).toEqual([...article, ...second])
  })
})
