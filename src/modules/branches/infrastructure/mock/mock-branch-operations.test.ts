import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"
import { openBranches } from "@/test/integration"

import { describeBranchOperationsContract } from "../../application/ports/branch-operations.contract"
import { MockBranchCatalog } from "./mock-branch-catalog"
import { MockBranchOperations } from "./mock-branch-operations"
import { mockSha } from "./mock-branches"

const GITZOURITE = fictionalRepository("gitzourite")
const CHANTIER = fictionalRepository("chantier")
const GITZOURITE_REVUE = fictionalRepository("gitzourite-revue")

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
  const touching = repository.commits.find(
    ({ files, parents }) => files.length > 0 && parents.length === 1
  )
  const touched = touching?.files[0]
  const beforeTouching = touching?.parents[0]
  if (
    touching === undefined ||
    touched === undefined ||
    beforeTouching === undefined
  )
    throw new Error("fixture")
  // A branch one commit behind its remote branch, that commit being the
  // one whose file is edited: fast-forwarding it would overwrite the edit.
  repository.setRemoteBranch({
    remote: "origin",
    name: "feat/touche",
    tip: touching.sha,
  })
  repository.setLocalBranch({
    name: "feat/touche",
    tip: beforeTouching,
    upstream: { remote: "origin", name: "feat/touche" },
  })
  // The seed's open branches: one behind its remote branch; the other,
  // once its remote branch holds what others pushed, diverged from it.
  const open = openBranches(repository)
  const behind = repository.localBranch(open.behind)
  const behindRemote = repository.remoteBranch("origin", open.behind)
  const pushed = repository.remoteServerBranch("origin", open.ahead)
  if (
    behind === undefined ||
    behindRemote === undefined ||
    pushed === undefined
  )
    throw new Error("fixture")
  repository.setRemoteBranch(pushed)
  repository.workTree.write({
    status: "modified",
    path: touched.path,
    oldPath: null,
    diff: { kind: "binary" },
  })
  // A branch checked out in a work tree linked to the repository.
  repository.setLocalBranch({
    name: "feat/revue",
    tip: main.tip,
    upstream: null,
  })
  world.addWorktree(GITZOURITE, GITZOURITE_REVUE, {
    kind: "branch",
    name: "feat/revue",
  })
  const stopped = world.repository(CHANTIER)
  stopped.setOperation({
    kind: "merge",
    theirs: stopped.localBranch("main")?.tip ?? "",
    message: { subject: "Merge branch 'main'", body: "" },
    files: [],
  })
  return {
    operations: new MockBranchOperations(world, instantClock),
    repository: GITZOURITE,
    local: branch("main"),
    untracked: { remote: "origin", name: branch("feat/export-pdf") },
    tracked: {
      remote: "origin",
      name: branch("main"),
      local: branch("main"),
    },
    behind: {
      remote: "origin",
      name: branch(open.behind),
      local: branch(open.behind),
      from: mockSha(behind.tip),
      to: mockSha(behindRemote.tip),
      commits: repository.divergence(behind.tip, behindRemote.tip).behind,
    },
    diverged: {
      remote: "origin",
      name: branch(open.ahead),
      local: branch(open.ahead),
      ahead: 1,
      behind: 1,
    },
    overwritingUpdate: {
      remote: "origin",
      name: branch("feat/touche"),
      local: branch("feat/touche"),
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
    elsewhere: { branch: branch("feat/revue"), worktree: GITZOURITE_REVUE },
    stopped: CHANTIER,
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

  it("moves the branch it fast-forwards in the shared world", async () => {
    const { world, operations, catalog } = setUp()
    const { behind } = openBranches(world.repository(GITZOURITE))

    await operations.checkout(GITZOURITE, {
      kind: "remote",
      remote: "origin",
      name: branch(behind),
    })

    const list = await catalog.list(GITZOURITE)
    expect(list.local.find(({ isHead }) => isHead)).toMatchObject({
      name: behind,
      upstream: { state: { kind: "tracking", ahead: 0, behind: 0 } },
    })
  })

  it("checks out nothing while files are left unmerged, HEAD unmoved", async () => {
    const { world, operations, catalog } = setUp()
    world
      .repository(GITZOURITE)
      .workTree.setConflicts([{ path: "package.json", kind: "both-modified" }])

    expect(
      await operations.checkout(GITZOURITE, {
        kind: "local",
        name: branch("main"),
      })
    ).toEqual({ ok: false, error: { kind: "unmerged-files", details: null } })
    const list = await catalog.list(GITZOURITE)
    expect(list.local.find(({ isHead }) => isHead)?.name).toBe("develop")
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

  /** develop's tip and its parent, with a local edit and an untracked file. */
  function onDevelop(world: MockGitWorld) {
    const repository = world.repository(GITZOURITE)
    const tip = repository.localBranch("develop")?.tip
    const commit = tip === undefined ? undefined : repository.commit(tip)
    const parent = commit?.parents[0]
    if (
      commit === undefined ||
      parent === undefined ||
      commit.files.length === 0
    )
      throw new Error("fixture")
    repository.workTree.write({
      status: "modified",
      path: "notes.md",
      oldPath: null,
      diff: { kind: "binary" },
    })
    repository.workTree.write({
      status: "untracked",
      path: "brouillon.txt",
      oldPath: null,
      diff: { kind: "binary" },
    })
    return {
      repository,
      parent: mockSha(parent),
      undone: commit.files.map(({ path }) => path),
    }
  }

  it("moves the branch, and stages what a soft reset undid", async () => {
    const { world, operations } = setUp()
    const { repository, parent, undone } = onDevelop(world)

    await operations.reset(GITZOURITE, {
      branch: branch("develop"),
      target: parent,
      mode: "soft",
    })

    expect(repository.localBranch("develop")?.tip).toBe(parent)
    expect(repository.workTree.staged.map(({ path }) => path)).toEqual(
      [...undone].sort()
    )
    expect(repository.workTree.unstaged.map(({ path }) => path)).toEqual([
      "brouillon.txt",
      "notes.md",
    ])
  })

  it("leaves what a mixed reset undid unstaged", async () => {
    const { world, operations } = setUp()
    const { repository, parent, undone } = onDevelop(world)

    await operations.reset(GITZOURITE, {
      branch: branch("develop"),
      target: parent,
      mode: "mixed",
    })

    expect(repository.workTree.staged).toEqual([])
    expect(repository.workTree.unstaged.map(({ path }) => path)).toEqual(
      [...undone, "brouillon.txt", "notes.md"].sort()
    )
  })

  it("discards every tracked change on a hard reset, keeping untracked files", async () => {
    const { world, operations } = setUp()
    const { repository, parent } = onDevelop(world)

    await operations.reset(GITZOURITE, {
      branch: branch("develop"),
      target: parent,
      mode: "hard",
    })

    expect(repository.localBranch("develop")?.tip).toBe(parent)
    expect(repository.workTree.staged).toEqual([])
    expect(repository.workTree.unstaged.map(({ path }) => path)).toEqual([
      "brouillon.txt",
    ])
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

  it("renames the branch checked out, keeping its upstream, HEAD following", async () => {
    const { operations, catalog } = setUp()

    await operations.rename(GITZOURITE, {
      name: branch("develop"),
      newName: branch("integration"),
    })

    const list = await catalog.list(GITZOURITE)
    expect(list.local.map(({ name }) => name)).not.toContain("develop")
    expect(list.local.find(({ isHead }) => isHead)).toMatchObject({
      name: "integration",
      upstream: { remote: "origin", name: "develop" },
    })
  })

  it("makes a branch track a remote branch, then none", async () => {
    const { operations, catalog } = setUp()
    const upstreamOfMain = async () =>
      (await catalog.list(GITZOURITE)).local.find(({ name }) => name === "main")
        ?.upstream

    await operations.setUpstream(GITZOURITE, {
      branch: branch("main"),
      upstream: { remote: "origin", name: branch("feat/export-pdf") },
    })
    expect(await upstreamOfMain()).toMatchObject({
      remote: "origin",
      name: "feat/export-pdf",
    })

    await operations.setUpstream(GITZOURITE, {
      branch: branch("main"),
      upstream: null,
    })
    expect(await upstreamOfMain()).toBeNull()
  })
})
