import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createTagServices } from "./composition"
import { MockTagCatalog } from "./infrastructure/mock/mock-tag-catalog"
import { MockTagOperations } from "./infrastructure/mock/mock-tag-operations"
import { TauriTagCatalog } from "./infrastructure/tauri/tauri-tag-catalog"
import { TauriTagOperations } from "./infrastructure/tauri/tauri-tag-operations"

describe("createTagServices", () => {
  it("runs git through Tauri inside the window", () => {
    const services = createTagServices({ dataSource: "tauri" })

    expect(services.catalog).toBeInstanceOf(TauriTagCatalog)
    expect(services.operations).toBeInstanceOf(TauriTagOperations)
  })

  it("works on the fictional world on the mocks", () => {
    const services = createTagServices({ dataSource: "mock" })

    expect(services.catalog).toBeInstanceOf(MockTagCatalog)
    expect(services.operations).toBeInstanceOf(MockTagOperations)
  })

  it("lets a test replace an adapter", () => {
    const catalog = new MockTagCatalog(new MockGitWorld(), instantClock)

    expect(createTagServices({ dataSource: "mock" }, { catalog }).catalog).toBe(
      catalog
    )
  })
})
