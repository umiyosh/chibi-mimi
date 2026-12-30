// Runs every check but the end-to-end run, which needs a browser and the network, and goes on after one that fails, so
// that one run shows everything there is to fix. GitHub Actions runs this same list for every change.
// quality:check is ESLint and knip together.
//
//   npm run check
import { spawnSync } from "node:child_process"

const checks = [
  "version:check",
  "vendor:check",
  "fmt-check",
  "typecheck",
  "test:scripts",
  "test:coverage",
  "quality:check",
  "package:store"
]

const failed = checks.filter((name) => {
  console.log(`\n== npm run ${name}`)
  return spawnSync("npm", ["run", "--silent", name], { stdio: "inherit" }).status !== 0
})
console.log(
  failed.length ? `\nfailed: ${failed.join(", ")}` : `\nall ${checks.length} checks passed`
)
process.exitCode = failed.length ? 1 : 0
