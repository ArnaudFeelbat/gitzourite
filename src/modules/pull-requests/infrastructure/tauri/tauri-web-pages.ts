import {
  gatewayErrorOf,
  invokeCommand,
} from "@/shared/infrastructure/tauri-invoke"

import type { WebPages } from "../../application/ports/web-pages"
import { nothingDto } from "./dto"

/**
 * Opens a page in the default browser through src-tauri/src/commands.rs,
 * which checks the URL: the webview has no opener permission of its own.
 */
export class TauriWebPages implements WebPages {
  async open(url: string): Promise<void> {
    const outcome = await invokeCommand("open_url", { url }, nothingDto)
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
  }
}
