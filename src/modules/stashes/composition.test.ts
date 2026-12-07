import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createStashServices } from "./composition"
import { MockStashCatalog } from "./infrastructure/mock/mock-stash-catalog"
import { MockStashOperations } from "./infrastructure/mock/mock-stash-operations"
import { TauriStashCatalog } from "./infrastructure/tauri/tauri-stash-catalog"
import { TauriStashOperations } from "./infrastructure/tauri/tauri-stash-operations"

describe("createStashServices", () => {
  it("runs git through Tauri inside the window", () => {
    const services = createStashServices({ dataSource: "tauri" })

    expect(services.catalog).toBeInstanceOf(TauriStashCatalog)
    expect(services.operations).toBeInstanceOf(TauriStashOperations)
  })

  it("works on the fictional world on the mocks", () => {
    const services = createStashServices({ dataSource: "mock" })

    expect(services.catalog).toBeInstanceOf(MockStashCatalog)
    expect(services.operations).toBeInstanceOf(MockStashOperations)
  })

  it("lets a test replace an adapter", () => {
    const catalog = new MockStashCatalog(new MockGitWorld(), instantClock)

    expect(
      createStashServices({ dataSource: "mock" }, { catalog }).catalog
    ).toBe(catalog)
  })
})
