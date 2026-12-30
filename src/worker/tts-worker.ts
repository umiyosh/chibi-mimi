// Runs chibi-tts and chibi-yomi off the offscreen document's main thread. The model files come from Hugging Face the
// first time and from Cache Storage afterwards; chibi-runtime checks their size and SHA-256 either way.
import { fetchModel, resolve } from "chibi-runtime"
import { load as loadSpeaker, type Speaker } from "chibi-runtime/tts"
import { load as loadReader } from "chibi-runtime/yomi"
import type { WorkerReply, WorkerRequest } from "../protocol"

const scope = self as unknown as DedicatedWorkerGlobalScope
const reply = (message: WorkerReply, transfer: Transferable[] = []) =>
  scope.postMessage(message, transfer)

let speaker: Promise<Speaker> | null = null

/** The reader's and the voice's model files download side by side; progress is over both, by size. */
async function load(): Promise<Speaker> {
  const sizes = { yomi: resolve("chibi-yomi").file.size, tts: resolve("chibi-tts").file.size }
  const received = { yomi: 0, tts: 0 }
  const track = (file: keyof typeof received) => (fraction: number) => {
    received[file] = fraction
    reply({
      type: "progress",
      fraction: (received.yomi * sizes.yomi + received.tts * sizes.tts) / (sizes.yomi + sizes.tts)
    })
  }
  const [reader, voiceModel] = await Promise.all([
    loadReader("chibi-yomi", { progress: track("yomi") }),
    fetchModel("chibi-tts", { progress: track("tts") })
  ])
  return loadSpeaker(voiceModel, { reader })
}

scope.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === "load") {
    speaker ??= load()
    try {
      await speaker
      reply({ type: "loaded" })
    } catch (error) {
      speaker = null
      reply({ type: "load-failed", message: String(error) })
    }
    return
  }
  try {
    const { audio, sampleRate } = (await speaker!).speak(data.text, { voice: data.voice })
    reply({ type: "audio", id: data.id, samples: audio, sampleRate }, [audio.buffer])
  } catch {
    reply({ type: "speak-failed", id: data.id })
  }
}
