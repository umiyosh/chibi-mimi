// Packs dist/extension/ into dist/chibi-mimi-<version>.zip, the file for the GitHub release and the Chrome Web Store.
// The manifest is at the root of the zip, as the store requires.
//
//   npm run package:store        builds the extension first
import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync, rmSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

/** Hidden files (.DS_Store, .env, .git), macOS archive data, source maps, sources and tests. */
const forbidden = /(^|\/)(\.[^/]*|__MACOSX|node_modules|src|tests|coverage)(\/|$)|\.(map|ts)$/

/** The files that Chrome loads by name. Without one of them the extension opens but does not read. */
export const needed = [
  "manifest.json",
  "popup.html",
  "popup.css",
  "popup.js",
  "page.js",
  "reading.css",
  "offscreen.html",
  "offscreen.js",
  "tts-worker.js"
]

/** Zips the files in `folder` and returns their names; throws if one is missing or does not belong in a release. */
export function pack(folder, zip) {
  const files = readdirSync(folder, { recursive: true })
    .filter((name) => statSync(join(folder, name)).isFile())
    .sort()
  const missing = needed.filter((name) => !files.includes(name))
  if (missing.length)
    throw new Error(`${folder} has no ${missing.join(", ")}; run npm run build first`)
  const unwanted = files.filter((name) => forbidden.test(name))
  if (unwanted.length) throw new Error(`these files must not be released: ${unwanted.join(", ")}`)

  rmSync(zip, { force: true })
  execFileSync("zip", ["-q", "-X", "-D", "-r", resolve(zip), "."], { cwd: folder })
  const packed = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n").sort()
  if (packed.join("\n") !== files.join("\n"))
    throw new Error(`${zip} does not hold the same files as ${folder}`)
  return files
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { name, version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
  const zip = join(root, "dist", `${name}-${version}.zip`)
  const files = pack(join(root, "dist", "extension"), zip)
  console.log(`packed ${files.length} files into ${relative(process.cwd(), zip)}`)
}
