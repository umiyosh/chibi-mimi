// The player and its marks, asked and told from outside: through a page of the extension, as the popup does, and in the
// article's tab. The end-to-end scenarios and scripts/store-assets.mjs use it.
import { setTimeout as sleep } from "node:timers/promises"

/** Sends the player a command and gives back its snapshot. */
export const command = (popup, message) =>
  popup.evaluate((it) => chrome.runtime.sendMessage({ target: "offscreen", ...it }), message)

export const snapshot = (popup) => command(popup, { type: "snapshot" })
export const seek = (popup, index) => command(popup, { type: "seek", index })

export async function until(popup, test, timeout = 60_000) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    last = await snapshot(popup).catch(() => null)
    if (last && test(last)) return last
    await sleep(100)
  }
  throw new Error(`timed out; last snapshot ${JSON.stringify(last)}`)
}

/** The text under each mark in the article's tab, without white space. */
export const marksOn = (page) =>
  page.evaluate(() => {
    const textOf = (name) =>
      [...(CSS.highlights.get(`chibi-mimi-${name}`) ?? [])].map(String).join("").replace(/\s/g, "")
    return { reading: textOf("reading"), next: textOf("next") }
  })
