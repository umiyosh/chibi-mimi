// The toolbar popup. It makes the tab the user clicked from hand its page to the offscreen player, and shows the
// player's snapshots. Closing it changes nothing: the player keeps playing and the next popup shows where it is.
import type { ErrorKind, OffscreenCommand, PopupEvent, Snapshot } from "../protocol"
import { chosenVoice, keepVoice, voices } from "../voice"

/** The page about AtodeKiku that the preview link opens. */
const previewUrl = "https://www.atodekiku.app/"

const guidance: Record<ErrorKind, [string, string]> = {
  restricted_tab: [
    "このページは Chrome の制限で読み取れません。",
    "通常の Web ページの記事を開いて、もう一度押してください。"
  ],
  no_article: [
    "このページから記事の本文を見つけられませんでした。",
    "記事の本文が表示されたページで、もう一度押してください。"
  ],
  model_failed: [
    "音声モデルを取得できませんでした。",
    "ネットワークにつながっているかを確かめて、もう一度押してください。"
  ],
  no_speech: ["読み上げられる日本語の文がありませんでした。", "日本語の記事で試してください。"],
  speech_failed: [
    "この記事の文を 1 つも読み上げられませんでした。",
    "日本語の記事かどうかを確かめて、もう一度押してください。"
  ]
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const view = {
  status: byId<HTMLParagraphElement>("status"),
  title: byId<HTMLParagraphElement>("title"),
  bar: byId<HTMLProgressElement>("bar"),
  seek: byId<HTMLInputElement>("seek"),
  hint: byId<HTMLParagraphElement>("hint"),
  read: byId<HTMLButtonElement>("read"),
  preview: byId<HTMLAnchorElement>("preview"),
  pause: byId<HTMLButtonElement>("pause"),
  stop: byId<HTMLButtonElement>("stop")
}

/** The sentence under the seek bar's thumb while the user moves it; the reading follows when they let go. */
let aimed: number | null = null

function render({ state }: Snapshot) {
  const reading = state.phase === "playing" || state.phase === "paused"
  const active = reading || state.phase === "preparing"
  if (!reading) aimed = null
  view.title.textContent = "title" in state ? state.title : ""
  view.hint.textContent = ""
  view.bar.hidden = state.phase !== "preparing"
  view.seek.hidden = !reading
  view.pause.hidden = !reading
  view.stop.hidden = !active
  view.read.textContent = active ? "この記事を最初から読む" : "この記事を読み上げる"
  switch (state.phase) {
    case "idle":
      view.status.textContent = "読みたい記事のタブで押してください。"
      return
    case "preparing":
      view.status.textContent =
        state.progress === null
          ? "読み上げを準備しています…"
          : `音声モデルを準備しています… ${Math.round(state.progress * 100)}%`
      if (state.progress === null) view.bar.removeAttribute("value")
      else view.bar.value = state.progress
      return
    case "playing":
    case "paused": {
      const index = aimed ?? state.index
      const position = `${index + 1} / ${state.total} 文`
      view.status.textContent = `${state.phase === "playing" ? "読み上げ中" : "一時停止中"}\u3000${position}`
      view.hint.textContent = state.clickable ? "本文をクリックしても移動できます。" : ""
      view.seek.max = String(state.total - 1)
      view.seek.valueAsNumber = index
      view.seek.setAttribute("aria-valuetext", position)
      view.pause.textContent = state.phase === "playing" ? "一時停止" : "再開"
      return
    }
    case "ended":
      if (state.failed === 0) {
        view.status.textContent = `最後まで読み上げました（${state.total} 文）。`
      } else {
        view.status.textContent = `${state.total}文中${state.failed}文は読み上げられませんでした。`
        view.hint.textContent = "音声を作れなかった文を飛ばして、残りを最後まで読み上げました。"
      }
      return
    case "error":
      ;[view.status.textContent, view.hint.textContent] = guidance[state.error]
  }
}

let latest: Snapshot = { version: 0, state: { phase: "idle" }, metrics: { audioSeconds: 0 } }
function show(snapshot: Snapshot) {
  if (snapshot.version < latest.version) return
  latest = snapshot
  render(snapshot)
}

async function hasPlayer(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT]
  })
  return contexts.length > 0
}

async function ensurePlayer() {
  if (await hasPlayer()) return
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [
      chrome.offscreen.Reason.AUDIO_PLAYBACK,
      chrome.offscreen.Reason.WORKERS,
      chrome.offscreen.Reason.DOM_PARSER
    ],
    justification:
      "Extract the article with DOMParser, synthesize speech in a worker and play it after the popup closes."
  })
}

const send = (command: OffscreenCommand) =>
  chrome.runtime.sendMessage<OffscreenCommand, Snapshot>(command)

/**
 * Has the tab hand its page, as it shows it now, to the player, and gives it the colors that mark the sentence being
 * read. Chrome refuses this for its own pages and the Web Store.
 */
async function openActiveTab(clickedAt: number) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const target = { tabId: tab!.id! }
  await chrome.scripting.insertCSS({ target, files: ["reading.css"] })
  // Chrome sends this function to the tab as source text, so it uses nothing from outside itself.
  const leaveTime = (at: number) => {
    window.chibiMimiClickedAt = at
  }
  // Sent together: a tab that is still loading answers late, and a popup closed meanwhile sends nothing more.
  await Promise.all([
    chrome.scripting.executeScript({ target, func: leaveTime, args: [clickedAt] }),
    chrome.scripting.executeScript({ target, files: ["page.js"] })
  ])
}

view.read.addEventListener("click", async () => {
  const clickedAt = Date.now()
  await ensurePlayer()
  try {
    await openActiveTab(clickedAt)
  } catch (error) {
    show({ ...latest, state: { phase: "error", error: "restricted_tab", detail: String(error) } })
  }
})
view.seek.addEventListener("input", () => {
  aimed = view.seek.valueAsNumber
  render(latest)
})
view.seek.addEventListener("change", async () => {
  aimed = null
  show(await send({ target: "offscreen", type: "seek", index: view.seek.valueAsNumber }))
})
// A thumb let go where it was picked up changes nothing, so `change` does not come. When it comes, it comes first.
for (const end of ["pointerup", "pointercancel", "blur"]) {
  view.seek.addEventListener(end, () =>
    setTimeout(() => {
      if (aimed === null) return
      aimed = null
      render(latest)
    })
  )
}
view.pause.addEventListener("click", async () => {
  show(
    await send({ target: "offscreen", type: latest.state.phase === "paused" ? "resume" : "pause" })
  )
})
view.stop.addEventListener("click", async () => {
  show(await send({ target: "offscreen", type: "stop" }))
})

for (const voice of voices) {
  const choice = document.querySelector<HTMLInputElement>(`#voice input[value="${voice}"]`)!
  choice.checked = voice === chosenVoice()
  choice.addEventListener("change", () => {
    keepVoice(voice)
    // Sent at once, for a popup that closes right after the click. Without a player nobody receives it, and the next
    // reading starts with the kept voice.
    send({ target: "offscreen", type: "voice", voice }).catch(() => {})
  })
}

chrome.runtime.onMessage.addListener((message: OffscreenCommand | PopupEvent) => {
  if (message.target === "popup") show(message.snapshot)
})

view.preview.href = previewUrl
render(latest)
if (await hasPlayer()) show(await send({ target: "offscreen", type: "snapshot" }))
