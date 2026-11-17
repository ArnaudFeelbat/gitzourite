import js from "@eslint/js"
import globals from "globals"
import reactHooks from "eslint-plugin-react-hooks"
import reactRefresh from "eslint-plugin-react-refresh"
import tseslint from "typescript-eslint"
import { defineConfig, globalIgnores } from "eslint/config"

// The dependency rule of CLAUDE.md ("Dependencies point inward only"), as
// no-restricted-imports patterns. One rule entry per file: ESLint replaces,
// not merges, a rule configured twice for the same file.
const ADAPTERS = {
  group: ["**/infrastructure", "**/infrastructure/**"],
  message: "Only composition and infrastructure name an adapter.",
}
const APPLICATION = {
  group: ["**/application", "**/application/**"],
  message: "domain does not depend on application.",
}
const UI = {
  group: ["**/ui", "**/ui/**"],
  message: "domain, application and infrastructure never import UI.",
}
const REACT = {
  group: [
    "react",
    "react/*",
    "react-dom",
    "react-dom/*",
    "react-router",
    "@tanstack/*",
  ],
  message: "No React or UI library in the core.",
}
const SCHEMA = {
  group: ["zod"],
  message: "domain holds no schema library; parse at the adapter boundary.",
}
const TAURI = {
  group: ["@tauri-apps/*"],
  message:
    "Tauri is reached only from infrastructure/tauri/ and shared/infrastructure/.",
}
const COMPOSITION = {
  group: ["@/composition/*"],
  message: "Only the composition root wires adapters.",
}
const COMPOSITION_EXCEPT_CONTEXT = {
  group: ["@/composition/*", "!@/composition/container-context"],
  message: "UI reaches services through useContainer() only.",
}
const BOOTSTRAP = {
  group: ["@/app/*"],
  message: "app/ is bootstrap; nothing depends on it.",
}
const OTHER_MODULE_INTERNALS = {
  group: ["@/modules/*/*", "@/modules/*/*/**"],
  message:
    "Import another module through its index.ts; inside a module, use relative imports.",
}
const ANY_MODULE = {
  group: ["@/modules/*", "@/modules/*/**"],
  message: "shared/ serves modules and never imports one.",
}

const LAYERS = {
  domain: [
    ADAPTERS,
    APPLICATION,
    UI,
    REACT,
    SCHEMA,
    TAURI,
    COMPOSITION,
    BOOTSTRAP,
  ],
  application: [ADAPTERS, UI, REACT, TAURI, COMPOSITION, BOOTSTRAP],
  infrastructure: [UI, REACT, COMPOSITION, BOOTSTRAP],
  ui: [ADAPTERS, TAURI, COMPOSITION_EXCEPT_CONTEXT, BOOTSTRAP],
}

const restrict = (files, patterns, ignores = []) => ({
  files,
  // A test builds its subject from adapters and the composition root.
  ignores: ["**/*.test.{ts,tsx}", ...ignores],
  rules: { "no-restricted-imports": ["error", { patterns }] },
})

const MODULE_TAURI_ADAPTER = "src/modules/*/infrastructure/tauri/**"

const layerRules = Object.entries(LAYERS).flatMap(([layer, patterns]) => [
  layer === "infrastructure"
    ? restrict(
        [`src/modules/*/${layer}/**/*.{ts,tsx}`],
        [...patterns, TAURI, OTHER_MODULE_INTERNALS],
        [MODULE_TAURI_ADAPTER]
      )
    : restrict(
        [`src/modules/*/${layer}/**/*.{ts,tsx}`],
        [...patterns, OTHER_MODULE_INTERNALS]
      ),
  restrict([`src/shared/${layer}/**/*.{ts,tsx}`], [...patterns, ANY_MODULE]),
])

export default defineConfig([
  // src-tauri/ is Rust; its build output and generated schemas are not ours.
  globalIgnores(["dist", "src-tauri"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // A number or a boolean prints the same in every language; objects and
      // functions do not, so they stay forbidden.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true, allowBoolean: true },
      ],
      // CLAUDE.md, Code Quality: no leftovers.
      "no-console": "error",
    },
  },
  {
    // shadcn primitives export their cva variants (buttonVariants, …) beside
    // the component, as the registry ships them. Hand-written modules keep the
    // rule, so a file that would break Fast Refresh is still caught.
    files: ["src/shared/ui/components/ui/**/*.tsx"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  restrict(["src/modules/*/*.{ts,tsx}"], [OTHER_MODULE_INTERNALS, TAURI]),
  ...layerRules,
  // A module's Tauri adapter is the one infrastructure folder that may.
  restrict(
    [`${MODULE_TAURI_ADAPTER}/*.{ts,tsx}`],
    [...LAYERS.infrastructure, OTHER_MODULE_INTERNALS]
  ),
  // Bootstrap and the composition root reach Tauri through
  // shared/infrastructure too.
  restrict(["src/app/**/*.{ts,tsx}", "src/composition/**/*.{ts,tsx}"], [TAURI]),
])
