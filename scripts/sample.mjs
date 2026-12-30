// Speaks a whole article as the extension does, sentence by sentence with the same model, in Node, and
// writes it to a WAV file to listen to. It reports any sentence that gave no audio.
//
//   node scripts/sample.mjs [fixture name, default long] [voice, default mio]
//
// writes artifacts/samples/<name>-<voice>.wav
import { mkdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { load } from "chibi-runtime/tts"
import { longArticle } from "../tests/e2e/harness.mjs"
import { extractInNode } from "./extract-node.mjs"
import { toPcm, writeWav } from "./wav.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const [name = "long", voice = "mio"] = process.argv.slice(2)
const html =
  name === "long"
    ? longArticle()
    : readFileSync(join(root, "tests", "e2e", "fixtures", `${name}.html`), "utf8")
const { title, sentences } = extractInNode(html, `http://127.0.0.1/fixtures/${name}.html`)

const speaker = await load("chibi-tts")
const started = performance.now()
const pcm = []
const silent = []
let seconds = 0
for (const [index, sentence] of sentences.entries()) {
  try {
    const { audio, sampleRate } = speaker.speak(sentence, { voice })
    pcm.push(toPcm(audio))
    seconds += audio.length / sampleRate
  } catch {
    silent.push({ index, sentence })
  }
}
const synthSeconds = (performance.now() - started) / 1000
mkdirSync(join(root, "artifacts", "samples"), { recursive: true })
const path = join(root, "artifacts", "samples", `${name}-${voice}.wav`)
writeWav(path, pcm, speaker.sampleRate)
console.log(
  JSON.stringify(
    {
      title,
      sentences: sentences.length,
      silent,
      audioSeconds: +seconds.toFixed(1),
      synthSeconds: +synthSeconds.toFixed(1),
      timesRealTime: +(seconds / synthSeconds).toFixed(1),
      path
    },
    null,
    2
  )
)
process.exit(silent.length ? 1 : 0)
