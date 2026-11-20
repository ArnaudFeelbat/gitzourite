import { load, type Store } from "@tauri-apps/plugin-store"

import { GatewayError } from "@/shared/application"

import type { GraphPreferences } from "../../application/ports/graph-preferences"
import { AUTO_GRAPH_WIDTH, type GraphWidth } from "../../domain/graph-width"
import { graphWidthDto } from "./dto"
import { graphWidthFromDto, graphWidthToDto } from "./mapper"

/** In the app's data folder, apart from the workspace's file. */
const STORE_FILE = "preferences.json"
const GRAPH_WIDTH_KEY = "graphWidth"

/** The graph's width in a store file, through the store plugin. */
export class TauriGraphPreferences implements GraphPreferences {
  #store: Promise<Store> | null = null

  async loadGraphWidth(): Promise<GraphWidth> {
    const kept = await this.#reach((store) =>
      store.get<unknown>(GRAPH_WIDTH_KEY)
    )
    // A value of another shape (an older or hand-edited file) loads as
    // the automatic width rather than keep the history from showing.
    const parsed = graphWidthDto.safeParse(kept)
    return parsed.success ? graphWidthFromDto(parsed.data) : AUTO_GRAPH_WIDTH
  }

  async saveGraphWidth(width: GraphWidth): Promise<void> {
    await this.#reach(async (store) => {
      await store.set(GRAPH_WIDTH_KEY, graphWidthToDto(width))
      // Written at once rather than on the plugin's debounce, so quitting
      // right after a drag keeps the width.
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
