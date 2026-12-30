// @vitest-environment jsdom
// Choosing the voice in the popup: what is offered, that it is kept, and a change while an article is read.
import { beforeEach, describe, expect, it } from "vitest"
import { voices } from "../../src/voice"
import {
  checkedVoice,
  chooseVoice,
  click,
  finishAll,
  finishSentence,
  good,
  loadPopup,
  long,
  openPopup,
  read,
  releaseAnswers,
  seekTo,
  settle,
  shown,
  stage
} from "./support/stage"

beforeEach(async () => {
  stage.kept.clear()
  await openPopup()
})

const times = (count: number, voice: string) => Array<string>(count).fill(voice)

describe("the choice", () => {
  it("offers each voice under a name that says what it sounds like, with mio chosen at first", () => {
    const offered = [...document.querySelectorAll<HTMLInputElement>("#voice input")]
    expect(offered.map(({ value }) => value)).toEqual(voices)
    expect(offered.map((it) => it.labels![0]!.textContent)).toEqual([
      "女性（みお）",
      "男性（やまと）"
    ])
    expect(checkedVoice()).toBe("mio")
  })

  it("reads in mio where nothing was chosen", async () => {
    await read(good)
    await finishAll()
    expect(stage.voices).toEqual(times(5, "mio"))
  })

  it("reads in the voice chosen before the first reading", async () => {
    await chooseVoice("yamato")
    expect(stage.asked).toEqual([])
    await read(good)
    await finishAll()
    expect(stage.voices).toEqual(times(5, "yamato"))
  })

  it("is kept for the next popup, also after Chrome was closed", async () => {
    await chooseVoice("yamato")
    await loadPopup()
    expect(checkedVoice()).toBe("yamato")
    await openPopup()
    expect(checkedVoice()).toBe("yamato")
    await read(good)
    expect(stage.voices).toEqual(["yamato"])
  })

  it("goes back to mio where the kept voice is not there any more", async () => {
    stage.kept.set("voice", "someone-else")
    await openPopup()
    expect(checkedVoice()).toBe("mio")
    await read(good)
    await finishAll()
    expect(stage.voices).toEqual(times(5, "mio"))
  })
})

describe("a change while an article is read", () => {
  it("lets the sentence that sounds end, and reads every one after it once in the new voice", async () => {
    await read(good)
    await finishSentence()
    const sounding = stage.sounding
    await chooseVoice("yamato")
    expect(stage.sounding).toBe(sounding)
    expect(shown("status")).toBe("読み上げ中　2 / 5 文")
    await finishAll()
    expect(stage.played).toEqual(good)
    expect(stage.voices).toEqual([...times(2, "mio"), ...times(3, "yamato")])
    expect(shown("status")).toBe("最後まで読み上げました（5 文）。")
  })

  it("does not synthesize the sentence that sounds again", async () => {
    await read(long)
    await chooseVoice("yamato")
    expect(stage.asked).toEqual([...long.slice(0, 3), ...long.slice(1, 3)])
  })

  it("drops the sentence that was being synthesized in the voice before", async () => {
    stage.heldAnswers = []
    await read(good)
    stage.heldAnswers.shift()!()
    await settle()
    // The first sentence sounds, and the second is being synthesized.
    await chooseVoice("yamato")
    await finishSentence()
    expect(stage.sounding).toBeNull()
    await releaseAnswers()
    stage.heldAnswers = null
    await finishAll()
    expect(stage.played).toEqual(good)
    expect(stage.voices).toEqual(["mio", ...times(4, "yamato")])
  })

  it("reads on in the last of several choices", async () => {
    stage.heldAnswers = []
    await read(good)
    stage.heldAnswers.shift()!()
    await settle()
    for (const voice of ["yamato", "mio", "yamato", "mio"]) await chooseVoice(voice)
    await releaseAnswers()
    stage.heldAnswers = null
    await finishAll()
    expect(stage.played).toEqual(good)
    expect(stage.voices).toEqual(times(5, "mio"))
  })

  it("stays paused, and goes on from the same sentence", async () => {
    await read(good)
    await finishSentence()
    await click("pause")
    await chooseVoice("yamato")
    expect(shown("status")).toBe("一時停止中　2 / 5 文")
    await click("pause")
    await finishAll()
    expect(stage.played).toEqual(good)
    expect(stage.voices).toEqual([...times(2, "mio"), ...times(3, "yamato")])
  })

  it("reads the same sentence in the new voice when the user moves to it again", async () => {
    await read(good)
    await finishSentence()
    await chooseVoice("yamato")
    await seekTo(1)
    await finishAll()
    expect(stage.played).toEqual([good[0], good[1], good[1], good[2], good[3], good[4]])
    expect(stage.voices).toEqual([...times(2, "mio"), ...times(4, "yamato")])
  })
})
