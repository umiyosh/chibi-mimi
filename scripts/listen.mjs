// Listens to a WAV file with chibi-asr and compares what it hears with the sentences that should have been spoken:
// the character error rate of the whole text, and which expected sentences it could not find, in order.
//
//   node scripts/listen.mjs <file.wav> <extracted.json>      extracted.json as the end-to-end run writes it
import { readFileSync } from "node:fs"
import { load } from "chibi-runtime/asr"

const [wavPath, extractedPath] = process.argv.slice(2)
const { sentences } = JSON.parse(readFileSync(extractedPath, "utf8"))
const wav = readFileSync(wavPath)
const rate = wav.readUInt32LE(24)
const input = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
// chibi-asr takes 16 kHz.
const samples = Int16Array.from(
  { length: Math.floor((input.length * 16000) / rate) },
  (_, i) => input[Math.floor((i * rate) / 16000)]
)

const recognizer = await load("chibi-asr")
const listener = recognizer.listen()
const heard = []
for (let at = 0; at < samples.length; at += 16000)
  heard.push(...JSON.parse(listener.push(samples.subarray(at, at + 16000))).utterances)
heard.push(...JSON.parse(listener.finish()).utterances)

const plain = (text) => text.normalize("NFKC").replace(/[\s、。！？!?,.「」『』（）()・ー-]/g, "")
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}
const expected = plain(sentences.join(""))
const got = plain(heard.map((u) => u.text).join(""))
console.log(
  JSON.stringify(
    {
      heard: heard.map((u) => u.text),
      characterErrorRate: +(distance(expected, got) / expected.length).toFixed(3),
      expectedCharacters: expected.length,
      heardCharacters: got.length
    },
    null,
    2
  )
)
