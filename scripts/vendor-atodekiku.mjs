// Copies AtodeKiku's article extraction and speech-text code, unmodified, from one pinned commit.
//
//   node scripts/vendor-atodekiku.mjs sync --from <AtodeKiku clone>   copy the files and record their SHA-256
//   node scripts/vendor-atodekiku.mjs check                           fail if a copied file was edited
//
// The files keep AtodeKiku's own layout under vendor/atodekiku/, so its tests and their relative imports of
// contracts/*.json run here as they do there.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repository = "https://github.com/umiyosh/AtodeKiku"
const commit = "60079e32e3868d19408195ce0b3c0e7f2cb9eb2b"
const files = [
  "src/entities/article/import/articleImport.ts",
  "src/entities/article/import/articleImport.test.ts",
  "src/entities/article/import/articleImportTable.ts",
  "src/entities/article/import/articleImportTable.test.ts",
  "src/entities/tts/text/ttsText.ts",
  "src/entities/tts/text/ttsText.test.ts",
  "src/entities/tts/text/markdownTableText.ts",
  "src/entities/tts/text/markdownTableText.test.ts",
  "src/entities/tts/text/speechMarkup.ts",
  "src/entities/tts/text/speechMarkup.test.ts",
  "contracts/speakable-markdown-images.json",
  "contracts/speakable-markdown-tables.json",
  "contracts/speech-markup.json"
]

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "vendor", "atodekiku")
const manifestPath = join(root, "SOURCE.json")
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex")

function sync(from) {
  const hashes = {}
  for (const file of files) {
    const bytes = execFileSync("git", ["-C", from, "show", `${commit}:${file}`])
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), bytes)
    hashes[file] = sha256(bytes)
  }
  writeFileSync(manifestPath, `${JSON.stringify({ repository, commit, files: hashes }, null, 2)}\n`)
  console.log(`copied ${files.length} files from ${repository} at ${commit}`)
}

function check() {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  const wrong = Object.entries(manifest.files).filter(
    ([file, hash]) => sha256(readFileSync(join(root, file))) !== hash
  )
  if (manifest.commit !== commit || wrong.length) {
    console.error(
      `vendor/atodekiku differs from ${commit}: ${wrong.map(([file]) => file).join(", ") || "SOURCE.json"}`
    )
    process.exit(1)
  }
  console.log(`vendor/atodekiku matches ${repository} at ${commit} (${files.length} files)`)
}

const [command, flag, value] = process.argv.slice(2)
if (command === "sync" && flag === "--from" && value) sync(value)
else if (command === "check") check()
else {
  console.error("usage: vendor-atodekiku.mjs sync --from <clone> | check")
  process.exit(2)
}
