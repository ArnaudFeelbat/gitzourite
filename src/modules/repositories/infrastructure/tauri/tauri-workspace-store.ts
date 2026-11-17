import { load, type Store } from "@tauri-apps/plugin-store"

import { GatewayError } from "@/shared/application"

import type { WorkspaceStore } from "../../application/ports/workspace-store"
import {
  EMPTY_WORKSPACE,
  type RepositoryWorkspace,
} from "../../domain/workspace"
import { workspaceDto } from "./dto"
import { workspaceFromDto, workspaceToDto } from "./mapper"

/** In the app's data folder. */
const STORE_FILE = "workspace.json"
const WORKSPACE_KEY = "workspace"

/** The workspace in a store file, through the store plugin. */
export class TauriWorkspaceStore implements WorkspaceStore {
  #store: Promise<Store> | null = null

  async load(): Promise<RepositoryWorkspace> {
    const kept = await this.#reach((store) => store.get<unknown>(WORKSPACE_KEY))
    // The plugin already reads a file that is not JSON as empty; a value
    // of another shape (an older or hand-edited file) loads as empty too.
    const parsed = workspaceDto.safeParse(kept)
    return parsed.success ? workspaceFromDto(parsed.data) : EMPTY_WORKSPACE
  }

  async save(workspace: RepositoryWorkspace): Promise<void> {
    await this.#reach(async (store) => {
      await store.set(WORKSPACE_KEY, workspaceToDto(workspace))
      // Written at once rather than on the plugin's debounce, so quitting
      // right after closing a tab keeps it closed.
      await store.save()
    })
  }

  async #reach<Value>(work: (store: Store) => Promise<Value>): Promise<Value> {
    try {
      this.#store ??= load(STORE_FILE, { autoSave: false, defaults: {} })
      return await work(await this.#store)
    } catch (cause: unknown) {
      // The next call opens the store anew rather than keep a failed one.
      this.#store = null
      throw new GatewayError("unavailable", { cause })
    }
  }
}
