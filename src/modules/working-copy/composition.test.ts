import { describe, expect, it } from "vitest"

import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createWorkingCopyServices } from "./composition"
import { MockCommitter } from "./infrastructure/mock/mock-committer"
import { MockRepositoryWatcher } from "./infrastructure/mock/mock-repository-watcher"
import { MockWorkingCopy } from "./infrastructure/mock/mock-working-copy"
import { TauriCommitter } from "./infrastructure/tauri/tauri-committer"
import { TauriRepositoryWatcher } from "./infrastructure/tauri/tauri-repository-watcher"
import { TauriWorkingCopy } from "./infrastructure/tauri/tauri-working-copy"

describe("createWorkingCopyServices", () => {
  it("runs git through Tauri inside the window", () => {
    const services = createWorkingCopyServices({ dataSource: "tauri" })

    expect(services.workingCopy).toBeInstanceOf(TauriWorkingCopy)
    expect(services.committer).toBeInstanceOf(TauriCommitter)
    expect(services.watcher).toBeInstanceOf(TauriRepositoryWatcher)
  })

  it("works on the fictional world on the mocks", () => {
    const services = createWorkingCopyServices({ dataSource: "mock" })

    expect(services.workingCopy).toBeInstanceOf(MockWorkingCopy)
    expect(services.committer).toBeInstanceOf(MockCommitter)
    expect(services.watcher).toBeInstanceOf(MockRepositoryWatcher)
  })

  it("lets a test replace an adapter", () => {
    const watcher = new MockRepositoryWatcher(new MockGitWorld())

    expect(
      createWorkingCopyServices({ dataSource: "mock" }, { watcher }).watcher
    ).toBe(watcher)
  })
})
