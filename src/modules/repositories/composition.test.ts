import { describe, expect, it } from "vitest"

import { createRepositoryServices } from "./composition"
import { MockWorkspaceStore } from "./infrastructure/mock/mock-workspace-store"
import { TauriRepositoryLocator } from "./infrastructure/tauri/tauri-repository-locator"

describe("createRepositoryServices", () => {
  it("runs git through Tauri inside the window", () => {
    expect(
      createRepositoryServices({ dataSource: "tauri" }).locator
    ).toBeInstanceOf(TauriRepositoryLocator)
  })

  it("starts the mocks with a few recent repositories", async () => {
    const { workspace } = createRepositoryServices({ dataSource: "mock" })

    expect((await workspace.load()).recents.length).toBeGreaterThan(0)
  })

  it("lets a test replace an adapter", () => {
    const store = new MockWorkspaceStore()

    expect(
      createRepositoryServices({ dataSource: "mock" }, { workspace: store })
        .workspace
    ).toBe(store)
  })
})
