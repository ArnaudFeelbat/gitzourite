import { describe, expect, it } from "vitest"

import { parseCloneUrl } from "../../domain/clone-url"
import { childFolder, folderOfRepository } from "../../domain/path"
import type { KnownRepository } from "../../domain/repository"
import { EMPTY_WORKSPACE } from "../../domain/workspace"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import {
  MOCK_GONE_REPOSITORY,
  MOCK_PROJECTS,
  MOCK_REPOSITORIES,
  MockMachine,
} from "../../infrastructure/mock/mock-machine"
import { MockRepositoryLocator } from "../../infrastructure/mock/mock-repository-locator"
import { MockWorkspaceStore } from "../../infrastructure/mock/mock-workspace-store"
import { MockWorktrees } from "../../infrastructure/mock/mock-worktrees"
import {
  cloneRepository,
  createWorktree,
  openRepository,
  restoreWorkspace,
  type WorkspacePorts,
} from "./workspace-use-cases"

const { canopee, lanterne } = MOCK_REPOSITORIES

/** A repository as the locator describes it, whatever its HEAD. */
function described({ path, name }: KnownRepository) {
  return { path, name, head: expect.anything() as unknown }
}

function ports(store = new MockWorkspaceStore()): WorkspacePorts {
  return {
    locator: new MockRepositoryLocator(
      new MockMachine(),
      new MockGitWorld(),
      instantClock
    ),
    store,
  }
}

describe("openRepository", () => {
  it("opens the repository in a tab and keeps the workspace", async () => {
    const store = new MockWorkspaceStore()

    const opened = await openRepository(
      ports(store),
      EMPTY_WORKSPACE,
      childFolder(folderOfRepository(canopee.path), "src")
    )

    expect(opened.ok && opened.value.repository).toEqual(described(canopee))
    expect(opened.ok && opened.value.workspace.activePath).toBe(canopee.path)
    expect(await store.load()).toEqual(opened.ok && opened.value.workspace)
  })

  it("says a folder in no repository is not one, and keeps nothing", async () => {
    const store = new MockWorkspaceStore()

    const opened = await openRepository(
      ports(store),
      EMPTY_WORKSPACE,
      MOCK_PROJECTS
    )

    expect(opened).toEqual({ ok: false, error: { kind: "not-a-repository" } })
    expect(await store.load()).toBe(EMPTY_WORKSPACE)
  })
})

describe("cloneRepository", () => {
  it("opens the clone in a tab", async () => {
    const source = parseCloneUrl("https://github.com/feelbat/foret.git")
    if (!source.ok) throw new Error("fixture")

    const cloned = await cloneRepository(ports(), EMPTY_WORKSPACE, {
      url: source.value.url,
      destination: childFolder(MOCK_PROJECTS, "foret"),
    })

    expect(cloned.ok && cloned.value.workspace.tabs).toEqual([
      { path: `${MOCK_PROJECTS}/foret`, name: "foret" },
    ])
  })

  it("passes a failed clone on, opening nothing", async () => {
    const source = parseCloneUrl("https://github.com/feelbat/prive.git")
    if (!source.ok) throw new Error("fixture")

    const cloned = await cloneRepository(ports(), EMPTY_WORKSPACE, {
      url: source.value.url,
      destination: childFolder(MOCK_PROJECTS, "prive"),
    })

    expect(cloned).toMatchObject({ ok: false, error: { kind: "auth-failed" } })
  })
})

describe("createWorktree", () => {
  /** Ports and work trees over one machine and one world, as composed. */
  function linked(store: MockWorkspaceStore) {
    const machine = new MockMachine()
    const world = new MockGitWorld()
    const commit = world.repository(canopee.path).commits.at(-1)?.sha
    if (commit === undefined) throw new Error("fixture")
    return {
      commit,
      ports: {
        locator: new MockRepositoryLocator(machine, world, instantClock),
        store,
      },
      worktrees: new MockWorktrees(machine, world, instantClock),
    }
  }

  it("opens the new work tree in a tab, shown, and keeps the workspace", async () => {
    const store = new MockWorkspaceStore()
    const { commit, ports: linkedPorts, worktrees } = linked(store)
    const destination = childFolder(MOCK_PROJECTS, "canopee-arbre")

    const created = await createWorktree(
      linkedPorts,
      worktrees,
      { tabs: [canopee], activePath: canopee.path, recents: [canopee] },
      {
        repository: canopee.path,
        destination,
        start: { kind: "detached", commit },
      }
    )

    expect(created.ok && created.value.repository).toEqual({
      path: destination,
      name: "canopee-arbre",
      head: { kind: "detached", sha: commit },
    })
    expect(created.ok && created.value.workspace.tabs).toHaveLength(2)
    expect(created.ok && created.value.workspace.activePath).toBe(destination)
    expect(await store.load()).toEqual(created.ok && created.value.workspace)
  })

  it("passes a refused work tree on, opening nothing", async () => {
    const store = new MockWorkspaceStore()
    const { commit, ports: linkedPorts, worktrees } = linked(store)

    const created = await createWorktree(
      linkedPorts,
      worktrees,
      EMPTY_WORKSPACE,
      {
        repository: canopee.path,
        destination: MOCK_PROJECTS,
        start: { kind: "detached", commit },
      }
    )

    expect(created).toMatchObject({
      ok: false,
      error: { kind: "destination-exists" },
    })
    expect(await store.load()).toBe(EMPTY_WORKSPACE)
  })
})

describe("restoreWorkspace", () => {
  it("brings the tabs back, as they are now", async () => {
    const kept = {
      tabs: [canopee, lanterne],
      activePath: lanterne.path,
      recents: [],
    }

    const restored = await restoreWorkspace(ports(new MockWorkspaceStore(kept)))

    expect(restored).toEqual({
      workspace: kept,
      repositories: [described(canopee), described(lanterne)],
      dropped: [],
    })
  })

  it("drops a tab whose repository is gone, and keeps that", async () => {
    const store = new MockWorkspaceStore({
      tabs: [{ path: canopee.path, name: canopee.name }, MOCK_GONE_REPOSITORY],
      activePath: MOCK_GONE_REPOSITORY.path,
      recents: [MOCK_GONE_REPOSITORY],
    })

    const restored = await restoreWorkspace(ports(store))

    expect(restored.dropped).toEqual([MOCK_GONE_REPOSITORY])
    expect(restored.workspace).toEqual({
      tabs: [{ path: canopee.path, name: canopee.name }],
      activePath: canopee.path,
      // The recent stays: the person may still want to remove it.
      recents: [MOCK_GONE_REPOSITORY],
    })
    expect(await store.load()).toEqual(restored.workspace)
  })
})
