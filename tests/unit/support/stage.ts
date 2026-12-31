/// <reference types="vite/client" />
// The popup, the article's tab and the offscreen player together, for tests that drive them as the user does: only
// Chrome, the speech worker and the audio output are stand-ins. The stand-in worker cannot speak a sentence that
// contains 読めない.
import { expect, vi } from "vitest"
import popupHtml from "../../../static/popup.html?raw"
import type { WorkerReply, WorkerRequest } from "../../../src/protocol"

type Listener = (message: unknown, sender: unknown, sendResponse: (value: unknown) => void) => void
type Speech = { text: string; voice: string }
type Load = {
  reply: (message: WorkerReply) => Promise<void>
  /** The worker itself breaks, as when its script does not load. */
  crash: (message: string) => Promise<void>
}
type Source = { buffer: Speech | null; onended: (() => void) | null }

/** What the stand-ins and the tests share: the tests read what happened here, and set what is to happen. */
export const stage = {
  /** The tab that is active, and what the user has selected in it. */
  tab: document,
  selected: false,
  /** Fires `pagehide`, as when a tab goes to another page. */
  tabWindow: new EventTarget(),
  /** Every sentence the worker was asked for, and every sentence that started to play. */
  asked: [] as string[],
  played: [] as string[],
  /** The voice of each sentence in `played`. */
  voices: [] as string[],
  sounding: null as Source | null,
  /** When set, AudioContext.resume() stays pending until its entry here is called. */
  heldResumes: null as (() => void)[] | null,
  offscreenLoaded: Promise.resolve() as Promise<unknown>,
  pageLoaded: Promise.resolve(),
  /** When set, the tab is still loading and the popup closes meanwhile: scripts sent to the tab wait here, unanswered. */
  heldScripts: null as (() => Promise<void>)[] | null,
  /** What the extension's pages keep in localStorage. It outlasts the browser. */
  kept: new Map<string, string>(),
  /** The marks in the tab that is active, by name. */
  highlights: new Map<string, Set<Range>>(),
  /** When set, the worker's answers wait here until they are let go. */
  heldAnswers: null as (() => void)[] | null,
  /** When set, the model does not load by itself: each request to load it waits here for what the test makes of it. */
  heldLoads: null as Load[] | null
}

const speeches = new WeakMap<Float32Array, Speech>()

class FakeWorker {
  onmessage: ((event: { data: WorkerReply }) => void) | null = null
  onerror: ((event: { message: string }) => void) | null = null
  postMessage(request: WorkerRequest) {
    if (request.type === "speak") stage.asked.push(request.text)
    if (stage.heldLoads && request.type === "load") {
      stage.heldLoads.push({
        reply: (data) => {
          this.onmessage?.({ data })
          return settle()
        },
        crash: (message) => {
          this.onerror?.({ message })
          return settle()
        }
      })
      return
    }
    const answer = () => this.onmessage?.({ data: this.answer(request) })
    if (stage.heldAnswers && request.type === "speak") stage.heldAnswers.push(answer)
    else queueMicrotask(answer)
  }
  private answer(request: WorkerRequest): WorkerReply {
    if (request.type === "load") return { type: "loaded" }
    if (request.text.includes("読めない")) return { type: "speak-failed", id: request.id }
    const samples = new Float32Array(10)
    speeches.set(samples, request)
    return { type: "audio", id: request.id, samples, sampleRate: 10 }
  }
}

class FakeAudioContext {
  destination = {}
  resume() {
    return stage.heldResumes
      ? new Promise<void>((resolve) => stage.heldResumes!.push(resolve))
      : Promise.resolve()
  }
  suspend() {
    return Promise.resolve()
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const buffer = {
      text: "",
      voice: "",
      duration: length / sampleRate,
      getChannelData: () => ({
        set: (samples: Float32Array) => {
          Object.assign(buffer, speeches.get(samples)!)
        }
      })
    }
    return buffer
  }
  createBufferSource() {
    const source = {
      buffer: null as Source["buffer"],
      onended: null as Source["onended"],
      connect() {},
      start() {
        expect(stage.sounding, "two sentences at once").toBeNull()
        stage.sounding = source
        stage.played.push(source.buffer!.text)
        stage.voices.push(source.buffer!.voice)
      },
      stop() {
        if (stage.sounding === source) stage.sounding = null
      }
    }
    return source
  }
}

type PortEnd = {
  postMessage: (message: unknown) => void
  disconnect: () => void
  onMessage: { addListener: (listener: (message: unknown) => void) => void }
  onDisconnect: { addListener: (listener: () => void) => void }
}

/** Two connected ports. As in Chrome, only the other end hears of a disconnect, and a closed port cannot send. */
function connect(): [PortEnd, PortEnd] {
  let open = true
  const ends = [0, 1].map(() => ({
    message: [] as ((message: unknown) => void)[],
    gone: [] as (() => void)[]
  }))
  const port = (other: (typeof ends)[number], own: (typeof ends)[number]): PortEnd => ({
    postMessage: (message) => {
      if (!open) throw new Error("Attempting to use a disconnected port object")
      const copy = structuredClone(message)
      queueMicrotask(() => other.message.forEach((listener) => listener(copy)))
    },
    disconnect: () => {
      if (!open) return
      open = false
      queueMicrotask(() => other.gone.forEach((listener) => listener()))
    },
    onMessage: { addListener: (listener) => own.message.push(listener) },
    onDisconnect: { addListener: (listener) => own.gone.push(listener) }
  })
  return [port(ends[1]!, ends[0]!), port(ends[0]!, ends[1]!)]
}

/** The window of the article's tab, as the extension's scripts there see it. */
const tabView = () => ({
  document: stage.tab,
  location: { href: "https://example.com/article" },
  chrome: {
    runtime: {
      connect: () => (globalThis.chrome as unknown as ReturnType<typeof fakeChrome>).connectTab()
    }
  },
  addEventListener: stage.tabWindow.addEventListener.bind(stage.tabWindow),
  removeEventListener: stage.tabWindow.removeEventListener.bind(stage.tabWindow),
  getComputedStyle: () => ({ overflow: "visible", overflowY: "visible" }),
  CSS: { highlights: stage.highlights },
  Highlight: Set
})

type Injection = { func: (...args: unknown[]) => void; args: unknown[] } | { files: string[] }

/** Runs a function or page.js in the tab. As in Chrome, page.js runs from its start each time. */
async function executeScript(injection: Injection) {
  vi.stubGlobal("window", tabView())
  if ("func" in injection) {
    injection.func(...injection.args)
    return
  }
  expect(injection.files).toEqual(["page.js"])
  vi.resetModules()
  await import("../../../src/page/page")
}

function fakeChrome() {
  const listeners: Listener[] = []
  const connectListeners: ((port: PortEnd) => void)[] = []
  let contexts: object[] = []
  return {
    connectTab: () => {
      const [tabEnd, playerEnd] = connect()
      connectListeners.forEach((listener) => listener(playerEnd))
      return tabEnd
    },
    runtime: {
      onConnect: {
        addListener: (listener: (port: PortEnd) => void) => connectListeners.push(listener)
      },
      ContextType: { OFFSCREEN_DOCUMENT: "OFFSCREEN_DOCUMENT" },
      getContexts: () => Promise.resolve(contexts),
      onMessage: { addListener: (listener: Listener) => listeners.push(listener) },
      sendMessage: (message: unknown) => {
        let response: unknown
        for (const listener of listeners)
          listener(structuredClone(message), {}, (value) => {
            response = structuredClone(value)
          })
        return Promise.resolve(response)
      }
    },
    offscreen: {
      Reason: {},
      createDocument: async () => {
        contexts = [{}]
        stage.offscreenLoaded = import("../../../src/offscreen/offscreen")
        await stage.offscreenLoaded
      }
    },
    tabs: { query: () => Promise.resolve([{ id: 1 }]) },
    scripting: {
      insertCSS: async () => {},
      executeScript: (injection: Injection) => {
        if (!stage.heldScripts) return (stage.pageLoaded = executeScript(injection))
        stage.heldScripts.push(() => executeScript(injection))
        return new Promise<void>(() => {})
      }
    }
  }
}

/** The element's text with its line breaks and indentation as the one space that the browser shows for them. */
export const shown = (id: string) =>
  document
    .getElementById(id)!
    .textContent.replace(/[ \n]+/g, " ")
    .trim()
const turn = () => new Promise((resolve) => setTimeout(resolve, 0))
/** Waits until everything that does not depend on the audio output or a held resume() has happened. */
export const settle = async () => {
  await turn()
  await stage.offscreenLoaded
  await turn()
  await stage.pageLoaded
  await turn()
}
export const click = async (id: string) => {
  document.getElementById(id)!.click()
  await settle()
}
/** Opens an article in a new tab: a title, a paragraph for each sentence, and a link after them. */
export const openTab = (sentences: string[]) => {
  const [title, ...body] = sentences
  stage.tabWindow = new EventTarget()
  stage.selected = false
  stage.highlights = new Map()
  stage.tab = new DOMParser().parseFromString(
    `<html><head><title>${title}</title></head><body><nav>${title}</nav><article><h1>${title}</h1>${body.map((it) => `<p>${it}</p>`).join("")}</article></body></html>`,
    "text/html"
  )
  stage.tab.elementFromPoint = () => stage.tab.documentElement
  stage.tab.getSelection = () => ({ isCollapsed: !stage.selected }) as Selection
}
export const read = async (sentences: string[]) => {
  openTab(sentences)
  await click("read")
}
/**
 * Clicks a character of the text in `page`, on its left or its right half. The layout is a stand-in: every character is
 * a box of 10 by 10 in one row, and the caret goes to the nearer edge as it does in Chrome.
 */
export const clickText = async (
  page: Document,
  element: Element,
  offset: number,
  init: MouseEventInit & { half?: "left" | "right"; dy?: number } = {}
) => {
  const { half = "left", dy = 0, ...event } = init
  const node = element.firstChild!
  page.caretRangeFromPoint = () => {
    const caret = page.createRange()
    caret.setStart(node, offset + (half === "right" ? 1 : 0))
    return caret
  }
  const click = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    detail: 1,
    clientX: offset * 10 + (half === "right" ? 8 : 2),
    clientY: 5 + dy,
    ...event
  })
  element.dispatchEvent(click)
  await settle()
  return click
}
export const paragraph = (index: number, page = stage.tab) => page.querySelectorAll("h1, p")[index]!
export const seekBar = () => document.getElementById("seek") as HTMLInputElement
/** Moves the seek bar's thumb without letting go of it. */
export const drag = async (index: number) => {
  seekBar().valueAsNumber = index
  seekBar().dispatchEvent(new Event("input", { bubbles: true }))
  await settle()
}
export const drop = async () => {
  seekBar().dispatchEvent(new Event("change", { bubbles: true }))
  await settle()
}
export const seekTo = async (index: number) => {
  await drag(index)
  await drop()
}
export const chooseVoice = async (voice: string) => {
  document.querySelector<HTMLInputElement>(`#voice input[value="${voice}"]`)!.click()
  await settle()
}
export const checkedVoice = () =>
  document.querySelector<HTMLInputElement>("#voice input:checked")!.value
export const releaseAnswers = async () => {
  while (stage.heldAnswers!.length) {
    stage.heldAnswers!.shift()!()
    await settle()
  }
}
/** Lets the sentence that is playing reach its end. */
export const finishSentence = async () => {
  const source = stage.sounding!
  stage.sounding = null
  source.onended?.()
  await settle()
}
export const finishAll = async () => {
  while (stage.sounding) await finishSentence()
}

export const good = [
  "川辺の時計台",
  "川辺に立つ時計台の針が、百年ぶりに動き出しました。",
  "町の有志が三年かけて、すべての歯車を直しました。",
  "朝には、鐘の音が遠くの橋まで届きます。",
  "来年の春には、中を歩ける見学会が開かれます。"
]
export const withFailure = good.map((sentence, i) => (i === 2 ? `読めない${sentence}` : sentence))
export const other = [
  "丘の上の図書館",
  "丘の上の図書館に、新しい読書室ができました。",
  "窓からは港が見え、夕方には灯台の光も届きます。"
]

export const long = [
  "長い記事",
  ...Array.from({ length: 200 }, (_, i) => `これは長い記事の${i + 1}番目の文です。`)
]

/** Opens the popup, also a second time: the player that is there goes on. */
export async function loadPopup() {
  vi.resetModules()
  document.body.innerHTML = new DOMParser()
    .parseFromString(popupHtml, "text/html")
    .querySelector("main")!.outerHTML
  await import("../../../src/popup/popup")
}

/** A new popup in a Chrome where nothing was read yet. */
export async function openPopup() {
  stage.asked = []
  stage.played = []
  stage.voices = []
  stage.sounding = null
  stage.heldResumes = null
  stage.heldAnswers = null
  stage.heldLoads = null
  stage.heldScripts = null
  stage.offscreenLoaded = Promise.resolve()
  vi.stubGlobal("chrome", fakeChrome())
  // Newer versions of Node have a localStorage of their own, which hides jsdom's.
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stage.kept.get(key) ?? null,
    setItem: (key: string, value: string) => stage.kept.set(key, value)
  })
  vi.stubGlobal("Worker", FakeWorker)
  vi.stubGlobal("AudioContext", FakeAudioContext)
  Range.prototype.getClientRects = function (this: Range) {
    return [new DOMRect(this.startOffset * 10, 0, 10, 10)] as unknown as DOMRectList
  }
  Element.prototype.checkVisibility = function (this: Element) {
    return !this.closest(".gone")
  }
  await loadPopup()
}
