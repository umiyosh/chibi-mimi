// @vitest-environment jsdom
// Clicks on the text of the article, in its tab.
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  click,
  clickText,
  finishAll,
  finishSentence,
  good,
  openPopup,
  openTab,
  other,
  paragraph,
  read,
  seekBar,
  settle,
  shown,
  stage
} from "./support/stage"

beforeEach(openPopup)

describe("clicks in the article's tab", () => {
  const hint = "本文をクリックしても移動できます。"
  const two = "前の文です。後の文です。"

  it("goes to the sentence of the character that was clicked, on either half of it", async () => {
    await read([...good, two])
    await clickText(stage.tab, paragraph(5), 5, { half: "right" })
    expect(shown("status")).toBe("読み上げ中　6 / 7 文")
    await clickText(stage.tab, paragraph(5), 6, { half: "left" })
    expect(shown("status")).toBe("読み上げ中　7 / 7 文")
  })

  it("is offered only when it works on the body, not on the title alone", async () => {
    // The extraction puts new text in the place of a link that runs a script, so the body is not found on the page.
    const [title, ...body] = good
    await read([title!, ...body.map((sentence) => `<a href="javascript:void(0)">${sentence}</a>`)])
    expect(shown("status")).toBe("読み上げ中　1 / 5 文")
    expect(shown("hint")).toBe("")
    expect(seekBar().hidden).toBe(false)
    await read(good.map((sentence, i) => (i > 0 ? `<b>${sentence}</b>` : sentence)))
    expect(shown("hint")).toBe(hint)
  })

  it("does nothing beside the text, on text that is not read, or for a click that means something else", async () => {
    await read(good)
    expect(shown("hint")).toBe(hint)
    await clickText(stage.tab, paragraph(3), 2, { clientX: 5000 })
    await clickText(stage.tab, paragraph(3), 2, { dy: 40 })
    await clickText(stage.tab, stage.tab.querySelector("nav")!, 1)
    await clickText(stage.tab, paragraph(3), 2, { detail: 2 })
    await clickText(stage.tab, paragraph(3), 2, { metaKey: true })
    stage.selected = true
    await clickText(stage.tab, paragraph(3), 2)
    stage.selected = false
    expect(stage.played).toEqual(good.slice(0, 1))
    await clickText(stage.tab, paragraph(3), 2)
    expect(stage.played).toEqual([good[0], good[3]])
  })

  it("leaves links and what the page handles itself to the page", async () => {
    openTab(good)
    paragraph(2).innerHTML = `<a href="/next">${good[2]}</a>`
    paragraph(3).addEventListener("click", (event) => event.preventDefault())
    await click("read")
    const onLink = await clickText(stage.tab, stage.tab.querySelector("a")!, 2)
    expect(onLink.defaultPrevented).toBe(false)
    await clickText(stage.tab, paragraph(3), 2)
    expect(stage.played).toEqual(good.slice(0, 1))
    expect((await clickText(stage.tab, paragraph(4), 2)).defaultPrevented).toBe(false)
    expect(stage.played).toEqual([good[0], good[4]])
  })

  it("does nothing on text the page has replaced since", async () => {
    await read(good)
    paragraph(3).textContent = "差し替えられた文です。"
    paragraph(4).firstChild!.nodeValue = "書き換えられた文です。"
    await clickText(stage.tab, paragraph(3), 2)
    await clickText(stage.tab, paragraph(4), 2)
    expect(stage.played).toEqual(good.slice(0, 1))
  })

  it("does nothing in a tab whose article was stopped, ended or replaced by another", async () => {
    const watched = (page: Document) => {
      const added = vi.spyOn(page, "addEventListener")
      const removed = vi.spyOn(page, "removeEventListener")
      return () => added.mock.calls.length - removed.mock.calls.length
    }
    for (const finish of [() => click("stop"), finishAll, () => read(other)]) {
      openTab(good)
      const old = stage.tab
      const listening = watched(old)
      await click("read")
      expect(listening()).toBe(1)
      await finish()
      expect(listening()).toBe(0)
      const before = [...stage.played]
      await clickText(old, paragraph(2, old), 2)
      expect(stage.played).toEqual(before)
    }
    await clickText(stage.tab, paragraph(2), 2)
    expect(stage.played.at(-1)).toBe(other[2])
  })

  it("moves the reading once for each click after the same tab was read again, also at once", async () => {
    openTab(good)
    document.getElementById("read")!.click()
    await click("read")
    await click("read")
    const before = stage.played.length
    await clickText(stage.tab, paragraph(3), 2)
    expect(stage.played.slice(before)).toEqual([good[3]])
    expect(shown("status")).toBe("読み上げ中　4 / 5 文")
    await finishSentence()
    expect(stage.played.slice(before)).toEqual([good[3], good[4]])
  })

  it("goes on reading without the clicks when the tab goes to another page", async () => {
    await read(good)
    stage.tabWindow.dispatchEvent(new Event("pagehide"))
    await settle()
    expect(shown("status")).toBe("読み上げ中　1 / 5 文")
    expect(shown("hint")).toBe("")
    await clickText(stage.tab, paragraph(3), 2)
    await finishAll()
    expect(stage.played).toEqual(good)
  })
})
