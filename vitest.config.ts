import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "vendor/atodekiku/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      include: ["src/**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}"],
      // Copied from AtodeKiku with its tests, and measured there; its path matches the pattern above too.
      exclude: ["vendor/**"],
      thresholds: { perFile: true, lines: 80, statements: 80, functions: 80, branches: 70 }
    }
  }
})
