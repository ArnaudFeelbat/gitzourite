import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createBranchServices } from "./composition"
import { MockBranchCatalog } from "./infrastructure/mock/mock-branch-catalog"
import { MockBranchOperations } from "./infrastructure/mock/mock-branch-operations"
import { MockRemoteSync } from "./infrastructure/mock/mock-remote-sync"
import { TauriBranchCatalog } from "./infrastructure/tauri/tauri-branch-catalog"
import { TauriBranchOperations } from "./infrastructure/tauri/tauri-branch-operations"
import { TauriRemoteSync } from "./infrastructure/tauri/tauri-remote-sync"

describe("createBranchServices", () => {
  it("runs git through Tauri inside the window", () => {
    const services = createBranchServices({ dataSource: "tauri" })

    expect(services.catalog).toBeInstanceOf(TauriBranchCatalog)
    expect(services.operations).toBeInstanceOf(TauriBranchOperations)
    expect(services.remotes).toBeInstanceOf(TauriRemoteSync)
  })

  it("works on the fictional world on the mocks", () => {
    const services = createBranchServices({ dataSource: "mock" })

    expect(services.catalog).toBeInstanceOf(MockBranchCatalog)
    expect(services.operations).toBeInstanceOf(MockBranchOperations)
    expect(services.remotes).toBeInstanceOf(MockRemoteSync)
  })

  it("lets a test replace an adapter", () => {
    const catalog = new MockBranchCatalog(new MockGitWorld(), instantClock)

    expect(
      createBranchServices({ dataSource: "mock" }, { catalog }).catalog
    ).toBe(catalog)
  })
})
