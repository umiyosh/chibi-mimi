// Checks that a release has one version: the tag, package.json, package-lock.json, static/manifest.json and the
// newest section of CHANGELOG.md. With --notes it prints that section's text, which becomes the release's notes.
//
//   node scripts/validate-release-version.mjs [v0.2.0] [--notes]     without a tag, package.json's version is expected
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

/** The version and the text of the first `## [x.y.z] - date` section. */
export function newestChanges(changelog) {
  const [, section = ""] = changelog.split(/^## /m)
  const [heading, ...lines] = section.split("\n")
  return {
    version: /^\[(.+)\] - \d{4}-\d{2}-\d{2}$/.exec(heading)?.[1],
    notes: lines.join("\n").trim()
  }
}

/** Throws unless `tag` is v<major>.<minor>.<patch> and every file in `versions` has that version. */
export function validateReleaseVersion(tag, versions) {
  const expected = /^v((0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*))$/.exec(tag)?.[1]
  if (!expected) throw new Error(`the tag must look like v0.2.0, not ${tag}`)
  const wrong = Object.entries(versions).filter(([, version]) => version !== expected)
  if (wrong.length)
    throw new Error(
      `${tag} does not match: ${wrong.map(([file, version]) => `${file} has ${version ?? "no version"}`).join(", ")}`
    )
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (file) => readFileSync(join(root, file), "utf8")
  const version = (file) => JSON.parse(read(file)).version
  const lock = JSON.parse(read("package-lock.json"))
  const changes = newestChanges(read("CHANGELOG.md"))
  const args = process.argv.slice(2)
  const tag = args.find((arg) => arg !== "--notes") ?? `v${version("package.json")}`
  try {
    validateReleaseVersion(tag, {
      "package.json": version("package.json"),
      "package-lock.json": lock.version,
      'package-lock.json packages[""]': lock.packages[""].version,
      "static/manifest.json": version("static/manifest.json"),
      "CHANGELOG.md": changes.version
    })
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  console.log(
    args.includes("--notes") ? changes.notes : `${tag} matches every version in the repository`
  )
}
