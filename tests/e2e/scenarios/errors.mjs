// What the user sees when reading cannot start, and that a model download that failed can be retried.
import { join } from "node:path"
import { until } from "../player.mjs"
import { isModelHost, out, playing, read, session, status } from "../session.mjs"

export async function errors() {
  let blocked = true
  const s = await session({ block: (host) => blocked && isModelHost(host) })
  try {
    const shown = {}
    await read(s, "chrome://version")
    await s.popup.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("Chrome の制限")
    )
    shown.restricted = [await status(s.popup), await s.popup.textContent("#hint")]
    await s.popup.screenshot({ path: join(out, "popup-error-restricted.png") })

    await read(s, "no-article")
    await until(
      s.popup,
      (snap) => snap.state.phase === "error" && snap.state.error === "no_article"
    )
    shown.noArticle = [await status(s.popup), await s.popup.textContent("#hint")]
    await s.popup.screenshot({ path: join(out, "popup-error-no-article.png") })

    await read(s, "blog")
    await until(
      s.popup,
      (snap) => snap.state.phase === "error" && snap.state.error === "model_failed"
    )
    shown.modelFailed = [await status(s.popup), await s.popup.textContent("#hint")]
    await s.popup.screenshot({ path: join(out, "popup-error-model.png") })

    blocked = false
    await s.popup.click("#read")
    await until(s.popup, playing)
    shown.retryAfterModelFailure = "played"
    return shown
  } finally {
    await s.close()
  }
}
