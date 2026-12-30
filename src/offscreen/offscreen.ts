// The one player. It outlives the popup: the popup sends commands and shows the snapshots this document publishes.
//
// An article is a list of sentences. The worker synthesizes one sentence at a time, at most `lookahead` ahead of the
// one playing, and each sentence plays as soon as it and those before it are ready. A stop or a new article takes a
// new session number, so a sentence the worker finishes for an older session is dropped instead of played. A move to
// another sentence keeps the session: the worker is asked for what is missing from the new position on. So does another
// voice: the sentence that sounds is heard to its end, and those after it are synthesized again.
import { readAdded, readPage, type Reading } from "../pages"
import type {
  ErrorKind,
  GrownPage,
  Metrics,
  OffscreenCommand,
  Page,
  PageCommand,
  PageEvent,
  PlayerState,
  PopupEvent,
  Snapshot,
  WorkerReply
} from "../protocol"
import { splitLine } from "../speech"
import { chosenVoice, type Voice } from "../voice"

const lookahead = 3

type Session = {
  id: number
  title: string
  /** Those of a page that is joined to the article while it is read are put where the page has them. */
  sentences: string[]
  /** The lines that the sentences are from. */
  lines: Set<string>
  /** The voice of the sentences in `ready`, and of those still to be synthesized. */
  voice: Voice
  clickedAt: number
  /** The sentence playing, or the next to play. */
  playing: number
  /** Synthesized sentences from the one playing on; null for one the model could not speak. */
  ready: Map<number, AudioBuffer | null>
  /** The sentences that were skipped because the model could not speak them. */
  failed: Set<number>
  source: AudioBufferSourceNode | null
  paused: boolean
  /** The page knows where the sentences are, and answers clicks. */
  clickable: boolean
}

let current = 0
let session: Session | null = null
let snapshot: Snapshot = { version: 0, state: { phase: "idle" }, metrics: { audioSeconds: 0 } }
let inflight: { session: number; index: number; voice: Voice } | null = null
let context: AudioContext | null = null
/** The tab of the article being read. Closing the port is what ends the click handling there and takes the mark away. */
let tab: chrome.runtime.Port | null = null

let worker: Worker | null = null
let model: Promise<void> | null = null
let modelLoaded = false
let settleModel: { resolve: () => void; reject: (error: Error) => void } | null = null

function publish(state: PlayerState, metrics: Partial<Metrics> = {}) {
  snapshot = { version: snapshot.version + 1, state, metrics: { ...snapshot.metrics, ...metrics } }
  const event: PopupEvent = { target: "popup", type: "snapshot", snapshot }
  // With the popup closed nobody receives this; the popup asks for the snapshot when it opens.
  chrome.runtime.sendMessage(event).catch(() => {})
}

function publishPosition(s: Session, metrics: Partial<Metrics> = {}) {
  const { title, playing: index, clickable } = s
  tellTab({ type: "reading", index })
  publish(
    { phase: s.paused ? "paused" : "playing", title, index, total: s.sentences.length, clickable },
    metrics
  )
}

function tellTab(event: PageEvent) {
  tab?.postMessage(event)
}

function leaveTab() {
  tab?.disconnect()
  tab = null
}

function fail(error: ErrorKind, detail: string) {
  leaveTab()
  publish({ phase: "error", error, detail })
}

function ensureModel(): Promise<void> {
  if (!worker) {
    worker = new Worker("tts-worker.js", { type: "module" })
    worker.onmessage = onWorkerReply
    worker.onerror = (event) => settleModel?.reject(new Error(event.message))
  }
  model ??= new Promise<void>((resolve, reject) => {
    settleModel = { resolve, reject }
    worker!.postMessage({ type: "load" })
  }).then(
    () => {
      modelLoaded = true
    },
    (error: Error) => {
      model = null
      throw error
    }
  )
  return model
}

function onWorkerReply({ data }: MessageEvent<WorkerReply>) {
  switch (data.type) {
    case "progress":
      if (snapshot.state.phase === "preparing")
        publish({ ...snapshot.state, progress: data.fraction })
      return
    case "loaded":
      settleModel?.resolve()
      return
    case "load-failed":
      settleModel?.reject(new Error(data.message))
      return
    case "audio":
    case "speak-failed":
      settleSentence(data)
  }
}

async function start(port: chrome.runtime.Port, clickedAt: number, page: Page) {
  stop()
  tab = port
  const id = current
  snapshot = { ...snapshot, metrics: { audioSeconds: 0 } }
  let reading: Reading
  try {
    reading = readPage(page)
  } catch (error) {
    fail("no_article", String(error))
    return
  }
  const { title, sentences } = reading
  if (sentences.length === 0) {
    fail("no_speech", "the article has no sentence to speak")
    return
  }
  const modelWarm = modelLoaded
  publish(
    { phase: "preparing", title, progress: modelWarm ? null : 0 },
    { extractMs: Date.now() - clickedAt, modelWarm }
  )
  try {
    await ensureModel()
  } catch (error) {
    if (id === current) fail("model_failed", String(error))
    return
  }
  if (id !== current) return
  context ??= new AudioContext()
  await context.resume()
  // Stopped, or another article started, while the audio output was starting.
  if (id !== current) return
  session = {
    id,
    title,
    sentences,
    lines: new Set(reading.lines),
    voice: chosenVoice(),
    clickedAt,
    playing: 0,
    ready: new Map(),
    failed: new Set(),
    source: null,
    paused: false,
    clickable: false
  }
  publish({ phase: "preparing", title, progress: null }, { modelMs: Date.now() - clickedAt })
  pump()
  locate(session, port, reading)
}

function locate(s: Session, port: chrome.runtime.Port, reading: Reading) {
  if (tab !== port) return
  const { sentences } = reading
  const runs = reading.locate()
  if (runs.length === 0) return
  tellTab({ type: "located", runs, at: sentences.length, count: 0 })
  // The popup invites to click the body, so what counts is that most of it, and not only the title, was found.
  const first = splitLine(s.title).length
  const found = new Set(runs.map(({ index }) => index).filter((index) => index >= first)).size
  s.clickable = found > (s.sentences.length - first) / 2
}

/** Goes on into a page that was joined to the article. What is being read, or is paused, stays as it is. */
function grow(page: GrownPage) {
  const s = session
  if (!s) return
  const { sentences, lines, runs, after } = readAdded(page, s)
  // Never above what sounds or is over: where the reading is past that place already, it goes on into them from here.
  const at = Math.max(Math.min(after + 1, s.sentences.length), s.source ? s.playing + 1 : s.playing)
  const count = sentences.length
  const moved = runs.map((run) => ({ ...run, index: at + run.index }))
  tellTab({ type: "located", runs: moved, at, count })
  if (count === 0) return
  s.sentences.splice(at, 0, ...sentences)
  const numberOf = (index: number) => (index < at ? index : index + count)
  s.ready = new Map([...s.ready].map(([index, speech]) => [numberOf(index), speech]))
  s.failed = new Set([...s.failed].map(numberOf))
  if (inflight?.session === s.id) inflight.index = numberOf(inflight.index)
  for (const line of lines) s.lines.add(line)
  publishPosition(s)
  pump()
}

function pump() {
  const s = session
  if (!s || inflight) return
  // The sentence that sounds needs no synthesis, also when its entry in `ready` went with the voice before.
  let index = s.source ? s.playing + 1 : s.playing
  while (s.ready.has(index)) index += 1
  if (index >= s.sentences.length || !isAhead(s, index)) return
  const { voice } = s
  inflight = { session: s.id, index, voice }
  worker!.postMessage({ type: "speak", id: index, text: s.sentences[index], voice })
}

const isAhead = (s: Session, index: number) => index >= s.playing && index < s.playing + lookahead

function settleSentence(reply: Extract<WorkerReply, { type: "audio" | "speak-failed" }>) {
  const request = inflight
  inflight = null
  const s = session
  if (s && request?.session === s.id && request.voice === s.voice) {
    let speech: AudioBuffer | null = null
    if (reply.type === "audio") {
      const buffer = context!.createBuffer(1, reply.samples.length, reply.sampleRate)
      buffer.getChannelData(0).set(reply.samples)
      snapshot.metrics.audioSeconds += buffer.duration
      speech = buffer
    }
    s.ready.set(request.index, speech)
    if (!s.source) playNext(s)
  }
  pump()
}

function playNext(s: Session) {
  while (s.ready.get(s.playing) === null) {
    s.failed.add(s.playing)
    s.ready.delete(s.playing)
    s.playing += 1
  }
  if (s.playing >= s.sentences.length) {
    session = null
    leaveTab()
    const total = s.sentences.length
    const failed = s.failed.size
    if (failed < total) publish({ phase: "ended", title: s.title, total, failed })
    else fail("speech_failed", "chibi-tts could not speak any sentence of this article")
    return
  }
  const buffer = s.ready.get(s.playing)
  if (!buffer) return
  const source = context!.createBufferSource()
  source.buffer = buffer
  source.connect(context!.destination)
  source.onended = () => {
    if (session !== s || s.source !== source) return
    s.source = null
    s.ready.delete(s.playing)
    s.playing += 1
    playNext(s)
    pump()
  }
  s.source = source
  source.start()
  const firstAudio = snapshot.metrics.firstAudioMs ?? Date.now() - s.clickedAt
  publishPosition(s, { firstAudioMs: firstAudio })
}

function silence(s: Session) {
  if (!s.source) return
  s.source.onended = null
  s.source.stop()
  s.source = null
}

/** While paused the audio clock stands still, so the sentence started here is heard from its beginning on resume. */
function seek(index: number) {
  const s = session
  if (!s || !(index in s.sentences)) return
  silence(s)
  s.playing = index
  for (const ready of s.ready.keys()) if (!isAhead(s, ready)) s.ready.delete(ready)
  playNext(s)
  // The sentence is still to be synthesized: the popup shows the new position already.
  if (session === s && !s.source) publishPosition(s)
  pump()
}

function changeVoice(voice: Voice) {
  const s = session
  if (!s || s.voice === voice) return
  s.voice = voice
  s.ready.clear()
  pump()
}

function setPaused(paused: boolean) {
  const s = session
  if (!s || !context) return
  s.paused = paused
  void (paused ? context.suspend() : context.resume())
  publishPosition(s)
}

function stop() {
  current += 1
  leaveTab()
  if (session) silence(session)
  session = null
}

chrome.runtime.onConnect.addListener((port) => {
  port.onMessage.addListener((command: PageCommand) => {
    if (command.type === "start") void start(port, command.clickedAt, command)
    else if (port !== tab) return
    else if (command.type === "grown") grow(command)
    else seek(command.index)
  })
  // The tab was closed or went to another page. The reading goes on without it.
  port.onDisconnect.addListener(() => {
    if (port !== tab) return
    tab = null
    if (!session?.clickable) return
    session.clickable = false
    publishPosition(session)
  })
})

chrome.runtime.onMessage.addListener(
  (message: OffscreenCommand | PopupEvent, _sender, sendResponse) => {
    if (message.target !== "offscreen") return
    switch (message.type) {
      case "seek":
        seek(message.index)
        break
      case "voice":
        changeVoice(message.voice)
        break
      case "pause":
        setPaused(true)
        break
      case "resume":
        setPaused(false)
        break
      case "stop":
        stop()
        publish({ phase: "idle" })
        break
      case "snapshot":
        break
    }
    sendResponse(snapshot)
  }
)
