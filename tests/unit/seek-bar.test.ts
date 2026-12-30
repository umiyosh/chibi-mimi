// @vitest-environment jsdom
// The seek bar of the popup.
import { beforeEach, describe, expect, it } from "vitest"
import {
  click,
  drag,
  drop,
  finishAll,
  finishSentence,
  good,
  loadPopup,
  long,
  openPopup,
  read,
  seekBar,
  seekTo,
  settle,
  shown,
  stage
} from "./support/stage"

beforeEach(openPopup)

describe("the seek bar", () => {
  it("is shown only while an article is read or paused", async () => {
    expect(seekBar().hidden).toBe(true)
    await read(good)
    expect(seekBar().hidden).toBe(false)
    expect([seekBar().min, seekBar().max, seekBar().value]).toEqual(["0", "4", "0"])
    await finishSentence()
    expect(seekBar().value).toBe("1")
    await click("pause")
    expect(seekBar().hidden).toBe(false)
    await click("pause")
    await finishAll()
    expect(seekBar().hidden).toBe(true)
  })

  it("stays under the user's thumb while the reading goes on, and moves it when let go", async () => {
    await read(good)
    await drag(4)
    await finishSentence()
    expect(stage.played).toEqual(good.slice(0, 2))
    expect(seekBar().value).toBe("4")
    expect(shown("status")).toBe("読み上げ中　5 / 5 文")
    await drop()
    expect(stage.played.at(-1)).toBe(good[4])
  })

  it("follows the reading again when the thumb is let go where it was", async () => {
    await read(good)
    await drag(2)
    await drag(0)
    await finishSentence()
    seekBar().dispatchEvent(new Event("pointerup"))
    await settle()
    expect(seekBar().value).toBe("1")
    expect(stage.played).toEqual(good.slice(0, 2))
  })

  it("shows the position of the reading in a popup that is opened again", async () => {
    await read(long)
    await seekTo(120)
    await loadPopup()
    await settle()
    expect([seekBar().value, seekBar().max]).toEqual(["120", "200"])
    expect(shown("status")).toBe("読み上げ中　121 / 201 文")
  })
})
