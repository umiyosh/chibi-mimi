// The quality gate: fails on every ESLint error or warning, the limits on size and complexity among them, and on
// everything that knip finds unused or undeclared. There is no baseline: what is wrong today fails today.
//
//   npm run quality:check        on GitHub Actions the table also goes to the job's summary
import { spawnSync } from "node:child_process"
import { appendFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

/** The violations in the output of `eslint --format json`. */
export function eslintViolations(reports, folder = root) {
  return reports.flatMap(({ filePath, messages }) =>
    messages.map(({ ruleId, line, message }) => ({
      check: `eslint ${ruleId ?? "(parser)"}`,
      place: `${relative(folder, filePath)}:${line ?? 1}`,
      detail: message
    }))
  )
}

/** The violations in the output of `knip --reporter json`: per file, one list for each type of issue. */
export function knipViolations({ issues }) {
  return issues.flatMap(({ file, owners: _owners, ...types }) =>
    Object.entries(types).flatMap(([type, found]) =>
      found.map((it) => {
        const names = [it].flat().map(({ name }) => name)
        const { line } = [it].flat()[0]
        return {
          check: `knip ${type}`,
          place: line ? `${file}:${line}` : file,
          detail: names.join(", ")
        }
      })
    )
  )
}

export function summary(violations) {
  if (!violations.length) return "Quality gate: no violations.\n"
  const cell = (text) => text.replaceAll("|", "\\|").replace(/\s+/g, " ")
  const rows = violations.map((it) => `| ${it.check} | ${it.place} | ${cell(it.detail)} |`)
  const head = [`Quality gate: ${violations.length} violations.`, "", "| check | place | detail |"]
  return `${[...head, "| --- | --- | --- |", ...rows].join("\n")}\n`
}

/** The JSON that the tool prints. It exits with 1 when it has something to report, and with more when it broke. */
function run(tool, args) {
  const bin = join(root, "node_modules", ".bin", tool)
  const { status, stdout, stderr, error } = spawnSync(bin, args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024
  })
  if (error || status === null || status > 1)
    throw new Error(`${tool} did not run: ${error?.message ?? stderr}`)
  return JSON.parse(stdout)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = [
    ...eslintViolations(run("eslint", [".", "--format", "json"])),
    ...knipViolations(run("knip", ["--reporter", "json"]))
  ]
  const text = summary(violations)
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
  if (violations.length) process.exitCode = 1
}
