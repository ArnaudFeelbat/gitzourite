import { resolve } from "node:path"
import { defineConfig } from "vitest/config"

// Apart from vite.config.ts on purpose: tests need none of the app's plugins.
// JSX comes from tsconfig's `react-jsx`, and CSS is off, so the test run does
// not depend on how the bundle is built.
export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    css: false,
    // Above Testing Library's 5 s wait (src/test/setup.ts), so a test that
    // waits several times on a busy machine fails on its own assertion.
    testTimeout: 15_000,
  },
})
