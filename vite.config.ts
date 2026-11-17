import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// The port Tauri's `devUrl` points at (src-tauri/tauri.conf.json). Strict, so
// a busy port fails loudly instead of serving on one the window never loads.
const DEV_SERVER_PORT = 1420

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  // Tauri prints its own errors in the same terminal; keep Vite's visible.
  clearScreen: false,
  server: {
    port: DEV_SERVER_PORT,
    strictPort: true,
    watch: {
      // The Rust side rebuilds itself; Vite reloading on its output would only
      // churn.
      ignored: ["**/src-tauri/**"],
    },
  },
})
