// The extension's extraction, run in Node: src/article.ts and the sentence splitter, bundled once and
// run on jsdom's DOM. The end-to-end run also loads `extractorBundle` into Chrome pages to compare the two.
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { runInThisContext } from "node:vm"
import { build } from "esbuild"
import { JSDOM } from "jsdom"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

export const extractorBundle = (
  await build({
    stdin: {
      contents: `import { extractArticle } from "./src/article";
                 import { toSentences } from "./src/speech";
                 globalThis.__extract = (html, sourceUrl) => { const a = extractArticle({ html, sourceUrl }); return { title: a.title, body: a.body, sentences: toSentences(a) }; };`,
      resolveDir: root,
      loader: "ts"
    },
    bundle: true,
    format: "iife",
    write: false
  })
).outputFiles[0].text

/** { title, body, sentences } of `html`, as the extension reads it. */
export function extractInNode(html, sourceUrl) {
  const dom = new JSDOM("")
  for (const key of ["DOMParser", "Node", "Element", "Document", "HTMLElement"])
    globalThis[key] = dom.window[key]
  // The bundle is this repository's own code, built just above.
  runInThisContext(extractorBundle)
  return globalThis.__extract(html, sourceUrl)
}
