import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createHistoryServices } from "./composition"
import { MockCommitHistory } from "./infrastructure/mock/mock-commit-history"
import { MockCommitInspector } from "./infrastructure/mock/mock-commit-inspector"
import { TauriCommitHistory } from "./infrastructure/tauri/tauri-commit-history"
import { TauriCommitInspector } from "./infrastructure/tauri/tauri-commit-inspector"

describe("createHistoryServices", () => {
  it("reads git through Tauri inside the window", () => {
    const services = createHistoryServices({ dataSource: "tauri" })

    expect(services.history).toBeInstanceOf(TauriCommitHistory)
    expect(services.inspector).toBeInstanceOf(TauriCommitInspector)
  })

  it("reads the fictional repositories on the mocks", () => {
    const services = createHistoryServices({ dataSource: "mock" })

    expect(services.history).toBeInstanceOf(MockCommitHistory)
    expect(services.inspector).toBeInstanceOf(MockCommitInspector)
  })

  it("lets a test replace an adapter", () => {
    const history = new MockCommitHistory(new MockGitWorld(), instantClock)

    expect(
      createHistoryServices({ dataSource: "mock" }, { history }).history
    ).toBe(history)
  })
})
