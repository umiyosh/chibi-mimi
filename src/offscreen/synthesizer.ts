// The speech worker and the model in it. The model stays loaded for the next article, and the worker is given one
// sentence at a time: ask for the next only when `isSpeaking` says no.
import type { WorkerReply, WorkerRequest } from "../protocol"
import type { Voice } from "../voice"

export type Speech = Extract<WorkerReply, { type: "audio" }>

type Loading = {
  resolve: () => void
  reject: (error: Error) => void
  onProgress: (fraction: number) => void
}

let worker: Worker | null = null
let model: Promise<void> | null = null
let loading: Loading | null = null
let loaded = false
let settleSpeech: ((speech: Speech | null) => void) | null = null

export const isLoaded = () => loaded
export const isSpeaking = () => settleSpeech !== null

/** Loads the model once; after a failure, the next call tries again. `onProgress` gets the fraction downloaded. */
export function loadModel(onProgress: (fraction: number) => void): Promise<void> {
  model ??= new Promise<void>((resolve, reject) => {
    loading = { resolve, reject, onProgress }
    request({ type: "load" })
  }).then(
    () => {
      loaded = true
    },
    (error: Error) => {
      model = null
      throw error
    }
  )
  return model
}

/** Null for a sentence that the model could not speak. `id` comes back in the worker's answer. */
export function speak(id: number, text: string, voice: Voice): Promise<Speech | null> {
  return new Promise((resolve) => {
    settleSpeech = resolve
    request({ type: "speak", id, text, voice })
  })
}

function request(message: WorkerRequest) {
  if (!worker) {
    worker = new Worker("tts-worker.js", { type: "module" })
    worker.onmessage = onReply
    worker.onerror = (event) => loading?.reject(new Error(event.message))
  }
  worker.postMessage(message)
}

function onReply({ data }: MessageEvent<WorkerReply>) {
  switch (data.type) {
    case "progress":
      loading?.onProgress(data.fraction)
      return
    case "loaded":
      loading?.resolve()
      return
    case "load-failed":
      loading?.reject(new Error(data.message))
      return
    case "audio":
    case "speak-failed": {
      const settle = settleSpeech
      settleSpeech = null
      settle?.(data.type === "audio" ? data : null)
    }
  }
}
