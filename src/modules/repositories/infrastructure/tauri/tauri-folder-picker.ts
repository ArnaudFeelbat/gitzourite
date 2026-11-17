import { open } from "@tauri-apps/plugin-dialog"

import { GatewayError } from "@/shared/application"

import type {
  FolderChoice,
  FolderPicker,
  FolderPurpose,
} from "../../application/ports/folder-picker"
import { parseFolderPath, type FolderPath } from "../../domain/path"
import { folderChoiceDto } from "./dto"

/** The system's folder picker, through the dialog plugin. */
export class TauriFolderPicker implements FolderPicker {
  /** Where each purpose's last choice was, for this run of the app. */
  readonly #lastChoice = new Map<FolderPurpose, FolderPath>()

  async choose(purpose: FolderPurpose, title: string): Promise<FolderChoice> {
    const lastChoice = this.#lastChoice.get(purpose)
    let answer: unknown
    try {
      answer = await open({
        directory: true,
        multiple: false,
        title,
        ...(lastChoice === undefined ? {} : { defaultPath: lastChoice }),
      })
    } catch (cause: unknown) {
      throw new GatewayError("unavailable", { cause })
    }
    const parsed = folderChoiceDto.safeParse(answer)
    if (!parsed.success) {
      throw new GatewayError("invalid-response", { cause: parsed.error })
    }
    if (parsed.data === null) {
      return { kind: "cancelled" }
    }
    const folder = parseFolderPath(parsed.data)
    if (folder === null) {
      throw new GatewayError("invalid-response", {
        cause: new Error(`The picker answered a relative path: ${parsed.data}`),
      })
    }
    this.#lastChoice.set(purpose, folder)
    return { kind: "chosen", folder }
  }
}
