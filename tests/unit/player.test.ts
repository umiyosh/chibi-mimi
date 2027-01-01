// @vitest-environment jsdom
// What the popup says and does, from the start of an article to its end or a stop, and moves to another sentence.
import { beforeEach, describe, expect, it } from "vitest"
import {
  click,
  clickText,
  finishAll,
  finishSentence,
  good,
  long,
  openPopup,
  other,
  paragraph,
  read,
  releaseAnswers,
  seekBar,
  seekTo,
  settle,
  shown,
  stage,
  withFailure
} from "./support/stage"

beforeEach(openPopup)

describe("what the popup says before it reads the page", () => {
  it("tells what the read button reads and that it is not sent, before the button and while an article is read", async () => {
    const disclosure = document.getElementById("disclosure")!
    const button = document.getElementById("read")!
    const text =
      "押すと、このタブのページの内容と URL を読み取ります。音声は端末の中で作り、ページの内容と URL は外部に送りません。"
    expect(shown("disclosure")).toBe(text)
    expect(
      disclosure.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(button.getAttribute("aria-describedby")).toBe("disclosure")
    expect(stage.asked).toEqual([])

    await read(good)
    expect(shown("disclosure")).toBe(text)
    expect(disclosure.hidden).toBe(false)
  })
})

describe("a page that is still loading", () => {
  it("is read once it has loaded, also when the popup was closed before that", async () => {
    stage.heldScripts = []
    await read(good)
    expect(stage.played).toEqual([])
    for (const run of stage.heldScripts) await run()
    await settle()
    expect(stage.played).toEqual([good[0]])
  })
})

describe("a page without an article", () => {
  it("is said to have none, and ends the reading before it", async () => {
    await read(good)
    await read(["お知らせ"])
    expect(shown("status")).toBe("このページから記事の本文を見つけられませんでした。")
    expect(shown("hint")).toBe("記事の本文が表示されたページで、もう一度押してください。")
    expect(document.getElementById("stop")!.hidden).toBe(true)
    expect(stage.sounding).toBeNull()

    await read(other)
    await finishAll()
    expect(stage.played).toEqual([good[0], ...other])
  })
})

describe("while the model is loading", () => {
  const bar = () => document.getElementById("bar") as HTMLProgressElement

  beforeEach(async () => {
    stage.heldLoads = []
    await read(good)
    expect(stage.heldLoads).toHaveLength(1)
  })

  it("shows how much of it is there, and reads once it is", async () => {
    const [load] = stage.heldLoads!
    expect(shown("status")).toBe("音声モデルを準備しています… 0%")
    await load!.reply({ type: "progress", fraction: 0.424 })
    expect(shown("status")).toBe("音声モデルを準備しています… 42%")
    expect(shown("title")).toBe(good[0])
    expect(bar().hidden).toBe(false)
    expect(bar().value).toBe(0.424)
    expect(stage.asked).toEqual([])

    await load!.reply({ type: "loaded" })
    expect(bar().hidden).toBe(true)
    await finishAll()
    expect(stage.played).toEqual(good)
  })

  it("goes on with the same download for another article, and reads only that one", async () => {
    const [load] = stage.heldLoads!
    await load!.reply({ type: "progress", fraction: 0.3 })
    await read(other)
    expect(stage.heldLoads).toHaveLength(1)
    await load!.reply({ type: "progress", fraction: 0.6 })
    expect(shown("status")).toBe("音声モデルを準備しています… 60%")
    expect(shown("title")).toBe(other[0])

    await load!.reply({ type: "loaded" })
    await finishAll()
    expect(stage.asked).toEqual(other)
    expect(stage.played).toEqual(other)
  })

  it("stays stopped after a stop, whatever comes of the download", async () => {
    const [load] = stage.heldLoads!
    await click("stop")
    await load!.reply({ type: "progress", fraction: 0.6 })
    expect(shown("status")).toBe("読みたい記事のタブで押してください。")
    await load!.reply({ type: "load-failed", message: "offline" })
    expect(shown("status")).toBe("読みたい記事のタブで押してください。")
    expect(stage.asked).toEqual([])
  })

  it("shows no download for the next article, for which the model is there already", async () => {
    await stage.heldLoads![0]!.reply({ type: "loaded" })
    stage.heldResumes = []
    await read(other)
    expect(stage.heldLoads).toHaveLength(1)
    expect(shown("status")).toBe("読み上げを準備しています…")
    expect(bar().hasAttribute("value")).toBe(false)
  })

  it.each([
    ["the download fails", "reply"],
    ["the worker breaks", "crash"]
  ] as const)("says so when %s, and loads it again at the next click", async (_, failure) => {
    const [load] = stage.heldLoads!
    if (failure === "reply") await load!.reply({ type: "load-failed", message: "offline" })
    else await load!.crash("no script")
    expect(shown("status")).toBe("音声モデルを取得できませんでした。")
    expect(shown("hint")).toBe("ネットワークにつながっているかを確かめて、もう一度押してください。")
    expect(stage.asked).toEqual([])

    await click("read")
    expect(shown("status")).toBe("音声モデルを準備しています… 0%")
    expect(stage.heldLoads).toHaveLength(2)
    await stage.heldLoads![1]!.reply({ type: "loaded" })
    await finishAll()
    expect(stage.played).toEqual(good)
  })
})

describe("one sentence at a time", () => {
  it("is asked of the worker, and another article waits for the one of the article before", async () => {
    stage.heldAnswers = []
    await read(good)
    expect(stage.asked).toEqual([good[0]])
    await read(other)
    expect(stage.asked).toEqual([good[0]])
    stage.heldAnswers.shift()!()
    await settle()
    expect(stage.asked).toEqual([good[0], other[0]])
    expect(stage.sounding).toBeNull()

    await releaseAnswers()
    stage.heldAnswers = null
    await finishAll()
    expect(stage.played).toEqual(other)
  })
})

describe("the link to the preview of AtodeKiku", () => {
  const preview = () => document.getElementById("preview") as HTMLAnchorElement

  it("says that it shows a preview, and opens it in a new tab that is not told where the user came from", () => {
    expect(preview().textContent).toBe("AtodeKiku（準備中）の予告を見る ↗")
    expect(preview().protocol).toBe("https:")
    expect(preview().target).toBe("_blank")
    expect(preview().relList.contains("noreferrer")).toBe(true)
  })

  it("carries nothing about the article, and leaves the reading as it is when clicked", async () => {
    const address = preview().href
    await read(good)
    expect(preview().href).toBe(address)
    expect(preview().search + preview().hash).toBe("")

    const playing = document.body.innerHTML
    // jsdom has no tabs to open.
    preview().addEventListener("click", (event) => event.preventDefault())
    preview().click()
    await settle()
    expect(document.body.innerHTML).toBe(playing)
    expect(stage.played).toEqual(good.slice(0, 1))
  })
})

describe("the end of an article", () => {
  it("says that the whole article was read when every sentence was", async () => {
    await read(good)
    await finishAll()
    expect(stage.played).toEqual(good)
    expect(shown("status")).toBe("最後まで読み上げました（5 文）。")
    expect(shown("hint")).toBe("")
  })

  it("plays on past a sentence that cannot be spoken and says how many were not read", async () => {
    await read(withFailure)
    await finishAll()
    expect(stage.played).toEqual(good.filter((_, i) => i !== 2))
    expect(shown("status")).toBe("5文中1文は読み上げられませんでした。")
  })

  it.each([
    ["first", [0]],
    ["last", [4]],
    ["first, a middle and the last", [0, 2, 4]]
  ])("counts the %s sentence when it cannot be spoken", async (_, failing) => {
    await read(good.map((sentence, i) => (failing.includes(i) ? `読めない${sentence}` : sentence)))
    await finishAll()
    expect(stage.played).toEqual(good.filter((_, i) => !failing.includes(i)))
    expect(shown("status")).toBe(`5文中${failing.length}文は読み上げられませんでした。`)
  })

  it("reports a failure, not an end, when no sentence could be spoken", async () => {
    await read(good.map((sentence) => `読めない${sentence}`))
    expect(stage.played).toEqual([])
    expect(shown("status")).toBe("この記事の文を 1 つも読み上げられませんでした。")
  })

  it("says that there is nothing to read when the article has no sentence", async () => {
    await read(["！！！", "。！？".repeat(20)])
    expect(stage.asked).toEqual([])
    expect(shown("status")).toBe("読み上げられる日本語の文がありませんでした。")
  })
})

describe("controls after a sentence could not be spoken", () => {
  it("keeps the count over a pause", async () => {
    await read(withFailure)
    await finishSentence()
    await click("pause")
    expect(shown("status")).toMatch(/^一時停止中/)
    await click("pause")
    expect(shown("status")).toMatch(/^読み上げ中/)
    await finishAll()
    expect(shown("status")).toBe("5文中1文は読み上げられませんでした。")
  })

  it("goes back to idle on stop", async () => {
    await read(withFailure)
    await finishSentence()
    await click("stop")
    expect(stage.sounding).toBeNull()
    expect(shown("status")).toBe("読みたい記事のタブで押してください。")
  })

  it("does not count it against the next article", async () => {
    await read(withFailure)
    await finishSentence()
    await read(other)
    await finishAll()
    expect(stage.played.slice(-other.length)).toEqual(other)
    expect(shown("status")).toBe("最後まで読み上げました（3 文）。")
  })
})

describe("while the audio output is still starting", () => {
  beforeEach(async () => {
    stage.heldResumes = []
    await read(good)
    expect(stage.heldResumes).toHaveLength(1)
  })

  it("does not start an article that was stopped", async () => {
    await click("stop")
    stage.heldResumes![0]!()
    await settle()
    expect(stage.asked).toEqual([])
    expect(stage.played).toEqual([])
    expect(shown("status")).toBe("読みたい記事のタブで押してください。")
  })

  it.each([
    ["before", [0, 1]],
    ["after", [1, 0]]
  ])(
    "plays only the new article when the old one's wait ends %s the new one's",
    async (_, order) => {
      await read(other)
      for (const i of order) {
        stage.heldResumes![i]!()
        await settle()
      }
      await finishAll()
      expect(stage.asked).toEqual(other)
      expect(stage.played).toEqual(other)
      expect(shown("status")).toBe("最後まで読み上げました（3 文）。")
    }
  )
})

describe.each([
  ["the seek bar", seekTo],
  ["a click on the text", (index: number) => clickText(stage.tab, paragraph(index), 3)]
])("moving with %s", (_, move) => {
  it("goes forward and back, plays from there on, and shows where it is", async () => {
    await read(good)
    await move(3)
    expect(shown("status")).toBe("読み上げ中　4 / 5 文")
    expect(seekBar().value).toBe("3")
    await move(1)
    expect(shown("status")).toBe("読み上げ中　2 / 5 文")
    await finishAll()
    expect(stage.played).toEqual([good[0], good[3], good[1], good[2], good[3], good[4]])
    expect(shown("status")).toBe("最後まで読み上げました（5 文）。")
  })

  it("starts the sentence again when it is the one playing", async () => {
    await read(good)
    await move(0)
    expect(stage.played).toEqual([good[0], good[0]])
    expect(shown("status")).toBe("読み上げ中　1 / 5 文")
  })

  it("reaches a sentence of a long article that is not synthesized yet, without the ones between", async () => {
    await read(long)
    await move(150)
    expect(stage.played).toEqual([long[0], long[150]])
    expect(stage.asked).toEqual([...long.slice(0, 3), ...long.slice(150, 153)])
    expect(shown("status")).toBe("読み上げ中　151 / 201 文")
    await finishSentence()
    expect(stage.played.at(-1)).toBe(long[151])
  })

  it("keeps to the last of several moves, whatever was being synthesized", async () => {
    await read(long)
    stage.heldAnswers = []
    for (const index of [150, 20, 90, 60]) {
      await move(index)
      expect(stage.sounding).toBeNull()
      expect(shown("status")).toBe(`読み上げ中\u3000${index + 1} / 201 文`)
    }
    await releaseAnswers()
    expect(stage.played).toEqual([long[0], long[60]])
    expect(shown("status")).toBe("読み上げ中　61 / 201 文")
    stage.heldAnswers = null
    await finishSentence()
    expect(stage.played.at(-1)).toBe(long[61])
  })

  it("stays paused, and resumes from the sentence chosen last", async () => {
    await read(long)
    await click("pause")
    await move(100)
    await move(50)
    expect(shown("status")).toBe("一時停止中　51 / 201 文")
    expect(stage.sounding?.buffer?.text).toBe(long[50])
    await click("pause")
    expect(shown("status")).toBe("読み上げ中　51 / 201 文")
    await finishSentence()
    expect(stage.played.at(-1)).toBe(long[51])
  })

  it("goes on after a chosen sentence that cannot be spoken, and counts it once", async () => {
    await read(withFailure)
    await move(2)
    expect(stage.sounding?.buffer?.text).toBe(good[3])
    await move(2)
    await finishAll()
    expect(shown("status")).toBe("5文中1文は読み上げられませんでした。")
  })

  it("does not bring a stopped article back", async () => {
    await read(good)
    stage.heldAnswers = []
    await move(4)
    await click("stop")
    await releaseAnswers()
    expect(stage.sounding).toBeNull()
    expect(shown("status")).toBe("読みたい記事のタブで押してください。")
    expect(seekBar().hidden).toBe(true)
  })
})
