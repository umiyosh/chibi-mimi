// What the popup, the article's tab, the offscreen document and the speech worker say to each other.
import type { Voice } from "./voice"

/** Why reading stopped, so the popup can say what the user can do next. */
export type ErrorKind =
  "restricted_tab" | "no_article" | "model_failed" | "no_speech" | "speech_failed"

/** The one player, which lives in the offscreen document. */
export type PlayerState =
  | { phase: "idle" }
  /** `progress` is the fraction of the model files downloaded, or null when nothing is downloading. */
  | { phase: "preparing"; title: string; progress: number | null }
  /** `clickable` is whether a click on the article's body moves the reading there. */
  | { phase: "playing" | "paused"; title: string; index: number; total: number; clickable: boolean }
  /** `failed` of the `total` sentences could not be synthesized and were skipped when their turn came. */
  | { phase: "ended"; title: string; total: number; failed: number }
  | { phase: "error"; error: ErrorKind; detail: string }

/** Milliseconds from the click, for the start-up measurements. */
export type Metrics = {
  extractMs?: number
  modelMs?: number
  firstAudioMs?: number
  /** Whether the model was already in memory when this article started. */
  modelWarm?: boolean
  /** Seconds of speech synthesized for this article so far. */
  audioSeconds: number
}

/** `version` grows with each snapshot, so a reader can drop one that arrives after a newer one. */
export type Snapshot = { version: number; state: PlayerState; metrics: Metrics }

export type OffscreenCommand =
  | { target: "offscreen"; type: "seek"; index: number }
  | { target: "offscreen"; type: "voice"; voice: Voice }
  | { target: "offscreen"; type: "pause" | "resume" | "stop" | "snapshot" }

export type PopupEvent = { target: "popup"; type: "snapshot"; snapshot: Snapshot }

/** `text` is the page's text without white space, which is what positions in the page count. */
export type Page = { html: string; url: string; text: string }

/** The page's text from position `from` up to `to`. */
export type Span = { from: number; to: number }

/** The page again, after text was `added` to it below its first sentence, and where the sentences known so far are. */
export type GrownPage = Page & { added: Span[]; read: Run[] }

/** From the article's tab. The port it comes over is open for as long as that article is read. */
export type PageCommand =
  | ({ type: "start"; clickedAt: number } & Page)
  /** Sent only after the answer to the one before, which is `located`. */
  | ({ type: "grown" } & GrownPage)
  | { type: "seek"; index: number }

/** A span that is read as part of the sentence `index`. */
export type Run = Span & { index: number }

export type PageEvent =
  /**
   * Where the sentences of the page that was sent last are; of a grown page, only those it added. They are `count`, and
   * those that had the number `at` or a higher one come after them now.
   */
  | { type: "located"; runs: Run[]; at: number; count: number }
  /** The sentence that is playing, or chosen to play next. */
  | { type: "reading"; index: number }

export type WorkerRequest =
  { type: "load" } | { type: "speak"; id: number; text: string; voice: Voice }

export type WorkerReply =
  | { type: "progress"; fraction: number }
  | { type: "loaded" }
  | { type: "load-failed"; message: string }
  | { type: "audio"; id: number; samples: Float32Array; sampleRate: number }
  | { type: "speak-failed"; id: number }
