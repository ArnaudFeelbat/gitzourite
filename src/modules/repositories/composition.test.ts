import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { createRepositoryServices } from "./composition"
import { parseFolderPath } from "./domain/path"
import {
  MOCK_PROJECTS,
  MOCK_REPOSITORIES,
} from "./infrastructure/mock/mock-machine"
import { MockWorkspaceStore } from "./infrastructure/mock/mock-workspace-store"
import { TauriRepositoryLocator } from "./infrastructure/tauri/tauri-repository-locator"
import { TauriWorktrees } from "./infrastructure/tauri/tauri-worktrees"

describe("createRepositoryServices", () => {
  it("runs git through Tauri inside the window", () => {
    expect(
      createRepositoryServices({ dataSource: "tauri" }).locator
    ).toBeInstanceOf(TauriRepositoryLocator)
  })

  it("adds work trees through Tauri inside the window", () => {
    expect(
      createRepositoryServices({ dataSource: "tauri" }).worktrees
    ).toBeInstanceOf(TauriWorktrees)
  })

  it("opens a work tree the mocks added", async () => {
    const { locator, worktrees } = createRepositoryServices(
      { dataSource: "mock" },
      {},
      { world: new MockGitWorld(), clock: instantClock }
    )
    const [main] = await worktrees.list(MOCK_REPOSITORIES.canopee.path)
    const destination = parseFolderPath(`${MOCK_PROJECTS}/canopee-arbre`)
    if (main === undefined || destination === null) throw new Error("fixture")
    const commit = new MockGitWorld().repository(main.path).commits.at(-1)?.sha
    if (commit === undefined) throw new Error("fixture")

    await worktrees.add({
      repository: main.path,
      destination,
      start: { kind: "detached", commit },
    })

    expect(await locator.inspect(destination)).toMatchObject({ ok: true })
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
