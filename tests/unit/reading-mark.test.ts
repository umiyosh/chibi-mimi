// @vitest-environment jsdom
// The mark on the sentence being read, in the article's tab.
import { beforeEach, describe, expect, it } from "vitest"
import {
  click,
  clickText,
  finishSentence,
  good,
  long,
  openPopup,
  openTab,
  other,
  paragraph,
  read,
  releaseAnswers,
  seekTo,
  stage,
  withFailure
} from "./support/stage"

beforeEach(openPopup)

describe("the mark on the sentence being read", () => {
  const textOf = (name: string, marks = stage.highlights) =>
    [...(marks.get(`chibi-mimi-${name}`) ?? [])].map(String).join("")
  const marks = () => ({ reading: textOf("reading"), next: textOf("next") })
  const on = (sentence: string) => ({ reading: sentence, next: "" })
  const hide = (index: number) => paragraph(index).classList.add("gone")

  it("goes from sentence to sentence with the reading, and is gone after the last", async () => {
    await read(good)
    for (const sentence of good) {
      expect(marks()).toEqual(on(sentence))
      expect(stage.sounding?.buffer?.text).toBe(sentence)
      await finishSentence()
    }
    expect(marks()).toEqual(on(""))
  })

  it("covers one sentence of a paragraph, with the punctuation, quotes and links in it", async () => {
    openTab([
      "港の案内",
      good[1]!,
      "船が着きました。It's 'open' at <a href='/x'>the port</a>です。次の船は夜です。"
    ])
    await click("read")
    await seekTo(3)
    expect(marks()).toEqual(on("It's 'open' at the portです。"))
  })

  it("follows the seek bar and clicks at once, also while paused, and stays over a resume", async () => {
    await read(long)
    stage.heldAnswers = []
    await seekTo(150)
    expect(stage.sounding).toBeNull()
    expect(marks()).toEqual(on(long[150]!))
    await releaseAnswers()
    stage.heldAnswers = null
    await click("pause")
    await clickText(stage.tab, paragraph(20), 3)
    expect(marks()).toEqual(on(long[20]!))
    await click("pause")
    expect(marks()).toEqual(on(long[20]!))
    expect(stage.sounding?.buffer?.text).toBe(long[20])
  })

  it("goes past a sentence that cannot be spoken", async () => {
    await read(withFailure)
    await finishSentence()
    await finishSentence()
    expect(marks()).toEqual(on(good[3]!))
  })

  it("leaves the article on a stop, and when another one is read", async () => {
    await read(good)
    await click("stop")
    expect(marks()).toEqual(on(""))
    await read(good)
    const before = stage.highlights
    await read(other)
    expect(textOf("reading", before)).toBe("")
    expect(marks()).toEqual(on(other[0]!))
  })

  it("starts over when the same tab is read again", async () => {
    await read(good)
    await seekTo(3)
    await click("read")
    expect(marks()).toEqual(on(good[0]!))
  })

  it("is on the part of a sentence that shows", async () => {
    openTab([
      "港の案内<span class='gone'>　コレクションでコンテンツを整理</span>",
      ...good.slice(1)
    ])
    await click("read")
    expect(stage.sounding?.buffer?.text).toContain("コレクション")
    expect(marks()).toEqual(on("港の案内"))
  })

  it("stays on the last sentence that shows while one that does not is read", async () => {
    await read(good)
    hide(2)
    await seekTo(2)
    expect(stage.sounding?.buffer?.text).toBe(good[2])
    expect(marks()).toEqual(on(good[1]!))
    await finishSentence()
    expect(marks()).toEqual(on(good[3]!))
  })

  it("shows where the reading will come to when nothing before it shows", async () => {
    await read(good)
    hide(0)
    hide(1)
    await seekTo(0)
    expect(marks()).toEqual({ reading: "", next: good[2] })
    await seekTo(2)
    expect(marks()).toEqual(on(good[2]!))
  })

  it("leaves out text that the page has changed or removed, and the reading goes on", async () => {
    await read(good)
    paragraph(1).firstChild!.nodeValue = "書き換えた文です。"
    paragraph(2).firstChild!.remove()
    await finishSentence()
    await finishSentence()
    expect(stage.sounding?.buffer?.text).toBe(good[2])
    expect(marks()).toEqual(on(good[0]!))
  })
})
