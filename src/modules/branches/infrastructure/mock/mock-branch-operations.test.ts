import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"

import { describeBranchOperationsContract } from "../../application/ports/branch-operations.contract"
import { MockBranchCatalog } from "./mock-branch-catalog"
import { MockBranchOperations } from "./mock-branch-operations"
import { mockSha } from "./mock-branches"

const GITZOURITE = fictionalRepository("gitzourite")

describeBranchOperationsContract(() => {
  const world = new MockGitWorld()
  const repository = world.repository(GITZOURITE)
  const main = repository.localBranch("main")
  if (main === undefined) throw new Error("fixture")
  // A local develop tracking nothing shadows origin/develop; and a branch
  // the mock refuses to switch to, for its local changes.
  repository.setLocalBranch({ name: "develop", tip: main.tip, upstream: null })
  repository.setLocalBranch({
    name: "feat/conflit-css",
    tip: main.tip,
    upstream: null,
  })
  // A file of some commit edited in the work tree: checking that commit
  // out would overwrite it.
  const touching = repository.commits.find(({ files }) => files.length > 0)
  const touched = touching?.files[0]
  if (touching === undefined || touched === undefined)
    throw new Error("fixture")
  repository.workTree.write({
    status: "modified",
    path: touched.path,
    oldPath: null,
    diff: { kind: "binary" },
  })
  return {
    operations: new MockBranchOperations(world, instantClock),
    repository: GITZOURITE,
    local: branch("main"),
    untracked: { remote: "origin", name: branch("feat/export-pdf") },
    tracked: {
      remote: "origin",
      name: branch("feat/cherry-pick"),
      local: branch("feat/cherry-pick"),
    },
    shadowed: { remote: "origin", name: branch("develop") },
    overwriting: branch("feat/conflit-css"),
    newName: branch("feat/nouvelle"),
    overwritingNewName: branch("feat/conflit-js"),
    commit: mockSha(main.tip),
    overwritingCommit: mockSha(touching.sha),
    merged: branch("fix/onglets"),
    unmerged: branch("fix/cherry-pick"),
    current: branch("develop"),
  }
})

describe("MockBranchOperations", () => {
  function setUp() {
    const world = new MockGitWorld()
    return {
      world,
      operations: new MockBranchOperations(world, instantClock),
      catalog: new MockBranchCatalog(world, instantClock),
    }
  }

  it("moves HEAD in the shared world on checkout", async () => {
    const { operations, catalog } = setUp()

    await operations.checkout(GITZOURITE, {
      kind: "remote",
      remote: "origin",
      name: branch("feat/export-pdf"),
    })

    const list = await catalog.list(GITZOURITE)
    expect(list.local.find(({ isHead }) => isHead)).toMatchObject({
      name: "feat/export-pdf",
      upstream: {
        remote: "origin",
        name: "feat/export-pdf",
        state: { kind: "tracking", ahead: 0, behind: 0 },
      },
    })
  })

  it("leaves a new branch where it started, HEAD unmoved", async () => {
    const { operations, catalog } = setUp()

    await operations.create(GITZOURITE, {
      name: branch("feat/nouvelle"),
      start: { kind: "local", name: branch("main") },
      checkout: false,
    })

    const list = await catalog.list(GITZOURITE)
    const main = list.local.find(({ name }) => name === "main")
    expect(list.local.find(({ name }) => name === "feat/nouvelle")).toEqual({
      name: "feat/nouvelle",
      tip: main?.tip,
      isHead: false,
      upstream: null,
    })
    expect(list.local.find(({ isHead }) => isHead)?.name).toBe("develop")
  })

  it("cannot start a branch in a repository with no commit", async () => {
    const { operations } = setUp()

    expect(
      await operations.create(fictionalRepository("brouillon"), {
        name: branch("feat/x"),
        start: { kind: "head" },
        checkout: true,
      })
    ).toMatchObject({ ok: false, error: { kind: "start-not-found" } })
  })

  it("removes a deleted branch from the world", async () => {
    const { operations, catalog } = setUp()

    await operations.delete(GITZOURITE, {
      name: branch("fix/cherry-pick"),
      force: true,
    })

    const list = await catalog.list(GITZOURITE)
    expect(list.local.map(({ name }) => name)).not.toContain("fix/cherry-pick")
  })

  it("detaches HEAD at the commit checked out", async () => {
    const { world, operations, catalog } = setUp()
    const repository = world.repository(GITZOURITE)
    const [, older] = repository.commits
    if (older === undefined) throw new Error("fixture")

    await operations.checkoutCommit(GITZOURITE, mockSha(older.sha))

    expect(repository.head).toEqual({ kind: "detached", sha: older.sha })
    const list = await catalog.list(GITZOURITE)
    expect(list.local.some(({ isHead }) => isHead)).toBe(false)
  })

  it("answers not-found for a commit the repository does not hold", async () => {
    const { operations } = setUp()

    await expect(
      operations.checkoutCommit(GITZOURITE, mockSha("f".repeat(40)))
    ).rejects.toMatchObject({ kind: "not-found" })
  })

  it("answers not-found for a branch gone since the list was read", async () => {
    const { operations } = setUp()

    await expect(
      operations.checkout(GITZOURITE, {
        kind: "local",
        name: branch("feat/disparue"),
      })
    ).rejects.toMatchObject({ kind: "not-found" })
  })
})
