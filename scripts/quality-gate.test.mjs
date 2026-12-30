import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { eslintViolations, knipViolations, summary } from "./quality-gate.mjs"

/** What the tool prints for a folder with these files. The tools' own output, so a change of its format shows here. */
function output(tool, args, files) {
  const folder = mkdtempSync(join(tmpdir(), "quality-gate-"))
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text)
    const bin = fileURLToPath(new URL(`../node_modules/.bin/${tool}`, import.meta.url))
    const { stdout, stderr } = spawnSync(bin, args, { cwd: folder, encoding: "utf8" })
    assert.ok(stdout, stderr)
    return JSON.parse(stdout)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

await test("reports an ESLint warning as well as an error", () => {
  const reports = output("eslint", [".", "--format", "json"], {
    "eslint.config.mjs": `export default [{ rules: { "max-params": ["warn", 1], "no-var": "error" } }]`,
    "a.js": "export function f(a, b) {\n  var c = a + b\n  return c\n}\n"
  })
  const found = eslintViolations(reports, "/").map(({ check, place }) => [
    check,
    place.split("/").at(-1)
  ])
  assert.deepEqual(found, [
    ["eslint max-params", "a.js:1"],
    ["eslint no-var", "a.js:2"]
  ])
})

await test("reports the unused files, exports and dependencies that knip finds", () => {
  const report = output("knip", ["--reporter", "json"], {
    "package.json": `{ "name": "a", "type": "module", "main": "index.js", "dependencies": { "left-pad": "1.0.0" } }`,
    "index.js": `import { used } from "./lib.js"\nused()\n`,
    "lib.js": "export const used = () => {}\nexport const unused = 1\n",
    "forgotten.js": "export const nothing = 1\n"
  })
  const found = knipViolations(report).map(
    ({ check, place, detail }) => `${check} ${place} ${detail}`
  )
  assert.deepEqual(found.sort(), [
    "knip dependencies package.json:1 left-pad",
    "knip exports lib.js:2 unused",
    "knip files forgotten.js forgotten.js"
  ])
})

await test("says so when there is nothing to report, and lists each violation when there is", () => {
  assert.match(summary([]), /no violations/)
  const text = summary([{ check: "eslint complexity", place: "a.ts:3", detail: "a | b" }])
  assert.match(text, /1 violations/)
  assert.match(text, /\| eslint complexity \| a\.ts:3 \| a \\\| b \|/)
})
