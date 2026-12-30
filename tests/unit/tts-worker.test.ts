// The speech worker, asked as the player asks it. Only chibi-runtime, which downloads and runs the models, is a stand-in.
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { WorkerReply, WorkerRequest } from "../../src/protocol"

type Progress = { progress: (fraction: number) => void }
const runtime = vi.hoisted(() => ({
  /** Downloads the reader's and the voice's model. */
  loadReader: vi.fn<(name: string, options: Progress) => Promise<string>>(),
  fetchModel: vi.fn<(name: string, options: Progress) => Promise<string>>(),
  speak:
    vi.fn<
      (text: string, options: { voice: string }) => { audio: Float32Array; sampleRate: number }
    >()
}))
vi.mock("chibi-runtime", () => ({
  resolve: (name: string) => ({ file: { size: name === "chibi-yomi" ? 300 : 100 } }),
  fetchModel: runtime.fetchModel
}))
vi.mock("chibi-runtime/yomi", () => ({ load: runtime.loadReader }))
vi.mock("chibi-runtime/tts", () => ({
  load: (model: string, { reader }: { reader: string }) => {
    expect([model, reader]).toEqual(["voice model", "reader"])
    return Promise.resolve({ speak: runtime.speak })
  }
}))

const scope = {
  onmessage: (_event: { data: WorkerRequest }): Promise<void> => Promise.reject(new Error("unset")),
  postMessage: (reply: WorkerReply, transfer: Transferable[]) => {
    replies.push(reply)
    transferred.push(...transfer)
  }
}
let replies: WorkerReply[]
let transferred: Transferable[]
const ask = (data: WorkerRequest) => scope.onmessage({ data })

beforeEach(async () => {
  replies = []
  transferred = []
  runtime.loadReader.mockReset().mockResolvedValue("reader")
  runtime.fetchModel.mockReset().mockResolvedValue("voice model")
  runtime.speak.mockReset().mockImplementation((text) => ({
    audio: new Float32Array(text.length),
    sampleRate: 24_000
  }))
  vi.stubGlobal("self", scope)
  vi.resetModules()
  await import("../../src/worker/tts-worker")
})

describe("loading the models", () => {
  it("tells the progress over both downloads by their size, and then that it is ready", async () => {
    runtime.loadReader.mockImplementation((_, { progress }) => {
      progress(0.5)
      return Promise.resolve("reader").finally(() => progress(1))
    })
    runtime.fetchModel.mockImplementation((_, { progress }) => {
      progress(1)
      return Promise.resolve("voice model")
    })
    await ask({ type: "load" })
    expect(replies).toEqual([
      { type: "progress", fraction: 150 / 400 },
      { type: "progress", fraction: 250 / 400 },
      { type: "progress", fraction: 1 },
      { type: "loaded" }
    ])
  })

  it("tells why a download failed, and tries again when asked again", async () => {
    runtime.fetchModel.mockRejectedValueOnce(new Error("no network"))
    await ask({ type: "load" })
    expect(replies).toEqual([{ type: "load-failed", message: "Error: no network" }])
    await ask({ type: "load" })
    expect(replies.slice(1)).toEqual([{ type: "loaded" }])
    await ask({ type: "speak", id: 0, text: "朝です。", voice: "mio" })
    expect(replies.at(-1)).toMatchObject({ type: "audio", id: 0 })
  })

  it("downloads once, however often it is asked", async () => {
    await Promise.all([ask({ type: "load" }), ask({ type: "load" })])
    await ask({ type: "load" })
    expect(replies).toEqual([{ type: "loaded" }, { type: "loaded" }, { type: "loaded" }])
    expect(runtime.loadReader).toHaveBeenCalledTimes(1)
    expect(runtime.fetchModel).toHaveBeenCalledTimes(1)
  })
})

describe("speaking a sentence", () => {
  beforeEach(async () => {
    await ask({ type: "load" })
    replies = []
  })

  it("answers with the speech and the number of the sentence, and hands the samples over without a copy", async () => {
    await ask({ type: "speak", id: 7, text: "朝です。", voice: "mio" })
    const samples = new Float32Array(4)
    expect(replies).toEqual([{ type: "audio", id: 7, samples, sampleRate: 24_000 }])
    expect(transferred).toEqual([samples.buffer])
  })

  it("speaks in the voice it is asked for, sentence by sentence", async () => {
    await ask({ type: "speak", id: 1, text: "朝です。", voice: "yamato" })
    await ask({ type: "speak", id: 2, text: "夜です。", voice: "mio" })
    expect(runtime.speak.mock.calls).toEqual([
      ["朝です。", { voice: "yamato" }],
      ["夜です。", { voice: "mio" }]
    ])
  })

  it("says which sentence it could not speak, and speaks the next one", async () => {
    runtime.speak.mockImplementationOnce(() => {
      throw new Error("no reading for this text")
    })
    await ask({ type: "speak", id: 1, text: "？", voice: "mio" })
    await ask({ type: "speak", id: 2, text: "夜です。", voice: "mio" })
    expect(replies.map(({ type, ...rest }) => [type, "id" in rest && rest.id])).toEqual([
      ["speak-failed", 1],
      ["audio", 2]
    ])
  })
})
