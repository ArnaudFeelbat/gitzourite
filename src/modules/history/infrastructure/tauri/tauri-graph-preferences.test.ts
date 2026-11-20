import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeGraphPreferencesContract } from "../../application/ports/graph-preferences.contract"
import { AUTO_GRAPH_WIDTH } from "../../domain/graph-width"
import { TauriGraphPreferences } from "./tauri-graph-preferences"

const RESOURCE_ID = 1

/**
 * Stands for the store plugin: one store file, `onDisk` before the app
 * opens it. Returns what the file holds once the plugin saved it, and
 * which file the app opened.
 */
function fakeStorePlugin(onDisk: Record<string, unknown> = {}): {
  saved: () => Record<string, unknown> | null
  opened: () => unknown
} {
  const memory = new Map(Object.entries(onDisk))
  let saved: Record<string, unknown> | null = null
  let opened: unknown = null
  mockIPC((command, args) => {
    const key = commandArgument(args, "key")
    switch (command) {
      case "plugin:store|load":
        opened = commandArgument(args, "path")
        return RESOURCE_ID
      case "plugin:store|get":
        return typeof key === "string" && memory.has(key)
          ? [memory.get(key), true]
          : [null, false]
      case "plugin:store|set":
        if (typeof key === "string") {
          memory.set(key, commandArgument(args, "value"))
        }
        return null
      case "plugin:store|save":
        saved = Object.fromEntries(memory)
        return null
      default:
        throw new Error(`unexpected ${command}`)
    }
  })
  return { saved: () => saved, opened: () => opened }
}

afterEach(() => {
  clearMocks()
})

describeGraphPreferencesContract(() => {
  fakeStorePlugin()
  return new TauriGraphPreferences()
})

describe("TauriGraphPreferences", () => {
  it("writes its own file at once, versioned", async () => {
    const plugin = fakeStorePlugin()

    await new TauriGraphPreferences().saveGraphWidth({
      kind: "set",
      pixels: 70,
    })

    expect(plugin.opened()).toBe("preferences.json")
    expect(plugin.saved()).toEqual({
      graphWidth: { version: 1, width: { kind: "set", pixels: 70 } },
    })
  })

  it.each([
    ["another shape", { width: "wide" }],
    [
      "a width that is not positive",
      { version: 1, width: { kind: "set", pixels: -4 } },
    ],
    ["an unknown version", { version: 2, width: { kind: "auto" } }],
  ])("loads %s as the automatic width", async (_case, kept) => {
    fakeStorePlugin({ graphWidth: kept })

    expect(await new TauriGraphPreferences().loadGraphWidth()).toEqual(
      AUTO_GRAPH_WIDTH
    )
  })

  it("throws unavailable when the store cannot be opened", async () => {
    mockIPC(() => tauriRejection("store.load not allowed"))

    await expect(
      new TauriGraphPreferences().loadGraphWidth()
    ).rejects.toMatchObject({
      name: "GatewayError",
      kind: "unavailable",
    })
  })
})
