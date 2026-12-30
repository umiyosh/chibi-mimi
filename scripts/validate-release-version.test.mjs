import assert from "node:assert/strict"
import test from "node:test"
import { newestChanges, validateReleaseVersion } from "./validate-release-version.mjs"

await test("a tag that every file agrees with passes", () => {
  validateReleaseVersion("v0.2.0", { "package.json": "0.2.0", "static/manifest.json": "0.2.0" })
})

await test("a file with another version, or none, is named", () => {
  assert.throws(
    () =>
      validateReleaseVersion("v0.2.0", {
        "package.json": "0.2.0",
        "static/manifest.json": "0.1.0",
        "CHANGELOG.md": undefined
      }),
    /static\/manifest\.json has 0\.1\.0, CHANGELOG\.md has no version/
  )
})

await test("a tag that is not v<major>.<minor>.<patch> fails", () => {
  for (const tag of ["0.2.0", "v0.2", "v0.2.0-beta", "v00.2.0"]) {
    assert.throws(() => validateReleaseVersion(tag, {}), /must look like v0\.2\.0/)
  }
})

await test("the newest changes are the first section, without its heading or the older ones", () => {
  const changelog =
    "# Changelog\n\nAbout.\n\n## [0.2.0] - 2026-12-26\n\n### Added\n\n- New.\n\n## [0.1.0] - 2026-12-01\n\n- Old.\n"
  assert.deepEqual(newestChanges(changelog), { version: "0.2.0", notes: "### Added\n\n- New." })
  assert.equal(newestChanges("# Changelog\n").version, undefined)
})
