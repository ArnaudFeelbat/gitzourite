import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeWorkspaceStoreContract } from "../../application/ports/workspace-store.contract"
import { EMPTY_WORKSPACE } from "../../domain/workspace"
import { TauriWorkspaceStore } from "./tauri-workspace-store"

const RESOURCE_ID = 1

/**
 * Stands for the store plugin: one store file, `onDisk` before the app
 * opens it. Returns what the file holds once the plugin saved it.
 */
function fakeStorePlugin(onDisk: Record<string, unknown> = {}): {
  saved: () => Record<string, unknown> | null
} {
  const memory = new Map(Object.entries(onDisk))
  let saved: Record<string, unknown> | null = null
  mockIPC((command, args) => {
    const key = commandArgument(args, "key")
    switch (command) {
      case "plugin:store|load":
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
  return { saved: () => saved }
}

afterEach(() => {
  clearMocks()
})

describeWorkspaceStoreContract(() => {
  fakeStorePlugin()
  return new TauriWorkspaceStore()
})

describe("TauriWorkspaceStore", () => {
  it("writes the file at once, versioned", async () => {
    const plugin = fakeStorePlugin()

    await new TauriWorkspaceStore().save(EMPTY_WORKSPACE)

    expect(plugin.saved()).toEqual({
      workspace: { version: 1, tabs: [], activePath: null, recents: [] },
    })
  })

  it("loads a value of another shape as the empty workspace", async () => {
    fakeStorePlugin({ workspace: { tabs: "everything" } })

    expect(await new TauriWorkspaceStore().load()).toEqual(EMPTY_WORKSPACE)
  })

  it("repairs a kept workspace that breaks its rules", async () => {
    fakeStorePlugin({
      workspace: {
        version: 1,
        tabs: [
          { path: "/a/canopee", name: "canopee" },
          { path: "/a/canopee", name: "canopee" },
        ],
        activePath: "/a/gone",
        recents: [],
      },
    })

    expect(await new TauriWorkspaceStore().load()).toEqual({
      tabs: [{ path: "/a/canopee", name: "canopee" }],
      activePath: "/a/canopee",
      recents: [],
    })
  })

  it("throws unavailable when the store cannot be opened", async () => {
    mockIPC(() => tauriRejection("store.load not allowed"))

    await expect(new TauriWorkspaceStore().load()).rejects.toMatchObject({
      name: "GatewayError",
      kind: "unavailable",
    })
  })
})
