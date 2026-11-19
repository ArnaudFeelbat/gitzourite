import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createIntegrationServices } from "./composition"
import { MockCherryPicker } from "./infrastructure/mock/mock-cherry-picker"
import { MockConflictResolver } from "./infrastructure/mock/mock-conflict-resolver"
import { MockFileOpener } from "./infrastructure/mock/mock-file-opener"
import { MockHistoryRewriter } from "./infrastructure/mock/mock-history-rewriter"
import { MockMerger } from "./infrastructure/mock/mock-merger"
import { MockPuller } from "./infrastructure/mock/mock-puller"
import { MockReverter } from "./infrastructure/mock/mock-reverter"
import { TauriCherryPicker } from "./infrastructure/tauri/tauri-cherry-picker"
import { TauriConflictResolver } from "./infrastructure/tauri/tauri-conflict-resolver"
import { TauriFileOpener } from "./infrastructure/tauri/tauri-file-opener"
import { TauriHistoryRewriter } from "./infrastructure/tauri/tauri-history-rewriter"
import { TauriMerger } from "./infrastructure/tauri/tauri-merger"
import { TauriPuller } from "./infrastructure/tauri/tauri-puller"
import { TauriReverter } from "./infrastructure/tauri/tauri-reverter"

describe("createIntegrationServices", () => {
  it("runs git through Tauri inside the window", () => {
    const services = createIntegrationServices({ dataSource: "tauri" })

    expect(services.merger).toBeInstanceOf(TauriMerger)
    expect(services.puller).toBeInstanceOf(TauriPuller)
    expect(services.cherryPicker).toBeInstanceOf(TauriCherryPicker)
    expect(services.reverter).toBeInstanceOf(TauriReverter)
    expect(services.historyRewriter).toBeInstanceOf(TauriHistoryRewriter)
    expect(services.resolver).toBeInstanceOf(TauriConflictResolver)
    expect(services.opener).toBeInstanceOf(TauriFileOpener)
  })

  it("works on the fictional world on the mocks", () => {
    const services = createIntegrationServices({ dataSource: "mock" })

    expect(services.merger).toBeInstanceOf(MockMerger)
    expect(services.puller).toBeInstanceOf(MockPuller)
    expect(services.cherryPicker).toBeInstanceOf(MockCherryPicker)
    expect(services.reverter).toBeInstanceOf(MockReverter)
    expect(services.historyRewriter).toBeInstanceOf(MockHistoryRewriter)
    expect(services.resolver).toBeInstanceOf(MockConflictResolver)
    expect(services.opener).toBeInstanceOf(MockFileOpener)
  })

  it("lets a test replace an adapter", () => {
    const merger = new MockMerger(new MockGitWorld(), instantClock)

    expect(
      createIntegrationServices({ dataSource: "mock" }, { merger }).merger
    ).toBe(merger)
  })
})
