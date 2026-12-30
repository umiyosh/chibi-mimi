// End-to-end run of the built extension in an isolated, muted Chrome for Testing, on self-made articles.
//
//   npm run build && npm run e2e [scenario ...]   writes artifacts/e2e/report.json, popup screenshots and WAV files
//
// Needs the network for the model download from Hugging Face. Each scenario records what it measured; a failed
// assertion marks the scenario failed and the run exits 1 after the others ran.
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { extractionMatchesAtodekiku } from "./scenarios/extraction-matches-atodekiku.mjs"
import { chooseVoice } from "./scenarios/choose-voice.mjs"
import { startUpTimes } from "./scenarios/start-up-times.mjs"
import { longArticleAndControls } from "./scenarios/long-article-and-controls.mjs"
import { seekLongArticle } from "./scenarios/seek-long-article.mjs"
import { seekPageOperations } from "./scenarios/seek-page-operations.mjs"
import { seekDivArticle } from "./scenarios/seek-div-article.mjs"
import { readingMark } from "./scenarios/reading-mark.mjs"
import { readingMarkScrolling } from "./scenarios/reading-mark-scrolling.mjs"
import { joinedPages } from "./scenarios/joined-pages.mjs"
import { errors } from "./scenarios/errors.mjs"
import { previewLink } from "./scenarios/preview-link.mjs"
import { network } from "./scenarios/network.mjs"
import { toolbarRound } from "./scenarios/toolbar-round.mjs"
import { out, site } from "./session.mjs"

const scenarios = {
  "extraction-matches-atodekiku": extractionMatchesAtodekiku,
  "start-up-times": startUpTimes,
  "long-article-and-controls": longArticleAndControls,
  "choose-voice": chooseVoice,
  "seek-long-article": seekLongArticle,
  "seek-page-operations": seekPageOperations,
  "seek-div-article": seekDivArticle,
  "reading-mark": readingMark,
  "reading-mark-scrolling": readingMarkScrolling,
  "joined-pages": joinedPages,
  errors,
  "preview-link": previewLink,
  network,
  "toolbar-round": toolbarRound
}
const report = { startedAt: new Date().toISOString(), scenarios: {} }
const only = process.argv.slice(2)

async function scenario(name, run) {
  if (only.length && !only.includes(name)) return
  const started = Date.now()
  try {
    report.scenarios[name] = { ok: true, ...(await run()) }
  } catch (error) {
    report.scenarios[name] = { ok: false, error: String(error?.stack ?? error) }
  }
  report.scenarios[name].seconds = (Date.now() - started) / 1000
  console.log(
    `${report.scenarios[name].ok ? "ok  " : "FAIL"} ${name} (${report.scenarios[name].seconds}s)`
  )
  if (!report.scenarios[name].ok) console.log(report.scenarios[name].error)
}

for (const [name, run] of Object.entries(scenarios)) await scenario(name, run)

site.close()
report.finishedAt = new Date().toISOString()
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2))
const failed = Object.entries(report.scenarios)
  .filter(([, r]) => !r.ok)
  .map(([name]) => name)
console.log(
  failed.length
    ? `failed: ${failed.join(", ")}`
    : `all ${Object.keys(report.scenarios).length} scenarios passed; report in ${out}`
)
process.exit(failed.length ? 1 : 0)
