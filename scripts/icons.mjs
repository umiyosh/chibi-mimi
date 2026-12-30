// Writes the toolbar and store icons from the owner's source image, which it only reads.
//
//   node scripts/icons.mjs <source.png>      (macOS: uses sips)
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const source = resolve(process.argv[2] ?? "")
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "static", "icons")
const before = createHash("sha256").update(readFileSync(source)).digest("hex")
for (const size of [16, 32, 48, 128]) {
  execFileSync(
    "sips",
    ["-z", String(size), String(size), source, "--out", join(out, `${size}.png`)],
    { stdio: "ignore" }
  )
}
const after = createHash("sha256").update(readFileSync(source)).digest("hex")
if (before !== after) throw new Error(`${source} changed while writing the icons`)
console.log(`wrote 16, 32, 48 and 128 px icons from ${source} (sha256 ${after}, unchanged)`)
