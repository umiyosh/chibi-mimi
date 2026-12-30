// The rules and limits of gsearch-social-signals, in the config format that ESLint 9 and later read.
import js from "@eslint/js"
import prettier from "eslint-config-prettier/flat"
import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import tseslint from "typescript-eslint"

export default defineConfig(
  globalIgnores([
    "dist",
    "artifacts",
    "coverage",
    // Copied unmodified from AtodeKiku, which has its own checks; `npm run vendor:check` fails if a byte of it changes.
    "vendor"
  ]),
  // A comment such as eslint-disable has no effect and is reported. An exception goes in this file, with its reason.
  { linterOptions: { noInlineConfig: true } },
  {
    // Every extension that a script can have, so that none gets past the checks; the same in knip.jsonc and, for
    // coverage, in vitest.config.ts.
    files: ["**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked, prettier],
    languageOptions: {
      globals: { ...globals.browser, ...globals.webextensions },
      parserOptions: {
        // The type options of gsearch-social-signals. `tsc` cannot take them, because vendor/ has errors under them.
        project: "./tsconfig.lint.json",
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      complexity: ["error", { max: 20 }],
      "max-depth": ["error", 4],
      "max-lines": ["error", { max: 500, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 120, skipBlankLines: true, skipComments: true }],
      "max-params": ["error", 5],
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: false }]
    }
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: globals.node },
    // Plain JavaScript, which gsearch-social-signals does not lint at all. It has no type annotations, so every value
    // out of JSON.parse() or a page is `any`, and these five would report each use of one.
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off"
    }
  }
)
