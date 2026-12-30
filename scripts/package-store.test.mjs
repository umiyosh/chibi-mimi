import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { needed, pack } from "./package-store.mjs"

function folderWith(t, files) {
  const base = mkdtempSync(join(tmpdir(), "chibi-mimi-pack-"))
  t.after(() => rmSync(base, { recursive: true }))
  for (const file of files) {
    mkdirSync(dirname(join(base, "extension", file)), { recursive: true })
    writeFileSync(join(base, "extension", file), file)
  }
  return { folder: join(base, "extension"), zip: join(base, "out.zip") }
}

const entries = (zip) =>
  execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n").sort()

await test("the zip has the manifest at its root and every file of the folder", (t) => {
  const { folder, zip } = folderWith(t, [...needed, "icons/16.png"])
  pack(folder, zip)
  assert.deepEqual(entries(zip), ["icons/16.png", ...needed].sort())
})

await test("packing again leaves out a file that is gone from the folder", (t) => {
  const { folder, zip } = folderWith(t, [...needed, "old.js"])
  pack(folder, zip)
  rmSync(join(folder, "old.js"))
  pack(folder, zip)
  assert.deepEqual(entries(zip), [...needed].sort())
})

await test("a folder without a manifest at its root, or without a file that Chrome loads, is not packed", (t) => {
  for (const file of ["manifest.json", "page.js"]) {
    const rest = needed.filter((name) => name !== file)
    const { folder, zip } = folderWith(t, [...rest, `extension/${file}`])
    assert.throws(() => pack(folder, zip), new RegExp(`has no ${file};`))
    assert.ok(!existsSync(zip))
  }
})

await test("files that must not be released stop the packing", (t) => {
  for (const file of [
    ".DS_Store",
    "icons/.DS_Store",
    ".env.local",
    "popup.js.map",
    "src/page/page.ts",
    "vendor/tts.d.ts"
  ]) {
    const { folder, zip } = folderWith(t, [...needed, file])
    assert.throws(() => pack(folder, zip), /must not be released/, file)
    assert.ok(!existsSync(zip))
  }
})
