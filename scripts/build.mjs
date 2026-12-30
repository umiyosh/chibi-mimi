// Builds the unpacked extension in dist/extension/, the folder that chrome://extensions loads.
//
// chibi-runtime finds its .wasm files next to its own modules (new URL(..., import.meta.url)), so it is copied with
// its package layout to vendor/chibi-runtime/ instead of being bundled, and the worker imports it from there.
import { build } from "esbuild"
import { cpSync, mkdirSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const out = join(root, "dist", "extension")
const runtime = join(root, "node_modules", "chibi-runtime")
const runtimeOut = join(out, "vendor", "chibi-runtime")

rmSync(out, { recursive: true, force: true })
cpSync(join(root, "static"), out, { recursive: true })

// Only the reader's and the voice's modules: the package's ASR and LLM runtimes are not used.
for (const file of [
  "index.mjs",
  "fetch.mjs",
  "load.mjs",
  "catalog.mjs",
  "frontend.js",
  "layer1.mjs",
  "tts.mjs",
  "yomi.mjs"
]) {
  cpSync(join(runtime, "js", file), join(runtimeOut, "js", file))
}
for (const crate of ["tts", "yomi"]) {
  cpSync(join(runtime, "dist", crate, "web"), join(runtimeOut, "dist", crate, "web"), {
    recursive: true,
    filter: (path) => !path.endsWith(".d.ts")
  })
}

mkdirSync(join(out, "licenses"), { recursive: true })
cpSync(join(runtime, "LICENSE"), join(out, "licenses", "chibi-runtime.txt"))
cpSync(
  join(root, "node_modules", "@mozilla", "readability", "LICENSE.md"),
  join(out, "licenses", "readability.txt")
)

const chibiRuntime = {
  name: "chibi-runtime",
  setup(plugin) {
    plugin.onResolve({ filter: /^chibi-runtime(\/(tts|yomi))?$/ }, ({ path }) => ({
      path: `./vendor/chibi-runtime/js/${path === "chibi-runtime" ? "index" : path.split("/")[1]}.mjs`,
      external: true
    }))
  }
}

const options = {
  outdir: out,
  bundle: true,
  target: "chrome116",
  legalComments: "eof",
  logLevel: "warning"
}
await build({
  ...options,
  entryPoints: {
    popup: join(root, "src", "popup", "popup.ts"),
    offscreen: join(root, "src", "offscreen", "offscreen.ts"),
    "tts-worker": join(root, "src", "worker", "tts-worker.ts")
  },
  format: "esm",
  plugins: [chibiRuntime]
})
// The popup has Chrome run this file in the article's tab, again for each reading. A function around it keeps the names
// of one run out of the way of the next.
await build({
  ...options,
  entryPoints: { page: join(root, "src", "page", "page.ts") },
  format: "iife"
})
console.log(`built ${out}`)
