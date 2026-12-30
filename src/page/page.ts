// Runs in the article's tab each time its reading starts: hands the page to the player, and while the player reads it,
// marks the sentence being read, turns a click on the text into a move to that sentence, and hands over text that is added.
import type { PageCommand, PageEvent } from "../protocol"
import { watchGrowth } from "./growth"
import { createMarks } from "./marks"
import { characterAt, readText } from "./text"
import type { View } from "./view"

declare global {
  interface Window {
    /** When the user pressed the read button. The popup leaves it here, out of the page's own reach. */
    chibiMimiClickedAt?: number
  }
}

const controls =
  "a, button, input, select, textarea, label, summary, audio, video, [contenteditable], [onclick], " +
  "[role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch]"

function openArticle(view: View, clickedAt: number) {
  const { document: page } = view
  const port = view.chrome.runtime.connect()
  const send = (command: PageCommand) => port.postMessage(command)
  const { text, pieces } = readText(page)
  const marks = createMarks(view)
  const now = () => ({ html: page.documentElement.outerHTML, url: view.location.href })
  const growth = watchGrowth(
    page,
    pieces,
    (all) => marks.placesIn(all),
    (grown) => send({ type: "grown", ...now(), ...grown })
  )

  const onClick = (event: MouseEvent) => {
    const plain =
      event.detail === 1 && !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    if (!plain || event.defaultPrevented || (event.target as Element).closest(controls)) return
    if (page.getSelection()?.isCollapsed === false) return
    const at = characterAt(page, event)
    const index = at === null ? undefined : marks.sentenceAt(at)
    if (index !== undefined) send({ type: "seek", index })
  }

  const leave = () => {
    growth.stop()
    marks.clear()
    page.removeEventListener("click", onClick)
    view.removeEventListener("pagehide", onPageHide)
  }
  // A page kept for the back button would come back with its listener but without its port.
  const onPageHide = () => {
    leave()
    port.disconnect()
  }
  port.onMessage.addListener((event: PageEvent) => {
    if (event.type === "reading") {
      marks.mark(event.index)
      return
    }
    page.addEventListener("click", onClick)
    marks.locate(growth.answered(), event)
  })
  port.onDisconnect.addListener(leave)
  view.addEventListener("pagehide", onPageHide)

  send({ type: "start", ...now(), text, clickedAt })
}

openArticle(window, window.chibiMimiClickedAt ?? Date.now())
