import { isTauri } from "@tauri-apps/api/core"

/**
 * Whether the app runs inside the Tauri window, where `invoke` reaches the
 * Rust side, rather than in a plain browser through `pnpm dev`.
 */
export function isInsideTauri(): boolean {
  return isTauri()
}
