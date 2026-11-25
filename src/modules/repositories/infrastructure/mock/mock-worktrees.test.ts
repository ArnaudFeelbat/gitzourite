import { describe, expect, it } from "vitest"

import { parseBranchName, type BranchName } from "@/shared/domain"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { describeWorktreesContract } from "../../application/ports/worktrees.contract"
import {
  parseFolderPath,
  type FolderPath,
  type RepositoryPath,
} from "../../domain/path"
import { MOCK_PROJECTS, MOCK_REPOSITORIES, MockMachine } from "./mock-machine"
import { MockRepositoryLocator } from "./mock-repository-locator"
import { MockWorktrees } from "./mock-worktrees"

function folder(text: string): FolderPath {
  const parsed = parseFolderPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function branch(text: string): BranchName {
  const parsed = parseBranchName(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

const CANOPEE = MOCK_REPOSITORIES.canopee.path

/** Leaves an untracked file in the work tree at `worktree`. */
function writeUntracked(world: MockGitWorld, worktree: RepositoryPath): void {
  world.repository(worktree).workTree.write({
    status: "untracked",
    path: "notes.txt",
    oldPath: null,
    diff: { kind: "text", hunks: [], truncated: false },
  })
}

/** A local branch of canopee that its HEAD is not on, and a commit of it. */
function canopeeFacts(world: MockGitWorld) {
  const repository = world.repository(CANOPEE)
  const head = repository.head
  const free = repository.localBranches.find(
    ({ name }) => head.kind !== "branch" || name !== head.name
  )
  const commit = repository.commits.at(-1)
  if (head.kind !== "branch" || free === undefined || commit === undefined) {
    throw new Error("fixture")
  }
  return { checkedOut: head.name, free: free.name, commit: commit.sha }
}

describeWorktreesContract(() => {
  const world = new MockGitWorld()
  const facts = canopeeFacts(world)
  return {
    worktrees: new MockWorktrees(new MockMachine(), world, instantClock),
    repository: CANOPEE,
    checkedOut: branch(facts.checkedOut),
    free: branch(facts.free),
    unused: branch("feat/nouveau"),
    commit: facts.commit,
    freeDestinations: [
      folder(`${MOCK_PROJECTS}/canopee-arbre`),
      folder(`${MOCK_PROJECTS}/canopee-2`),
    ],
    occupiedDestination: MOCK_PROJECTS,
    makeDirty: (worktree) => {
      writeUntracked(world, worktree)
    },
  }
})

describe("MockWorktrees", () => {
  it("adds a work tree the locator then opens, with the history it is linked to", async () => {
    const world = new MockGitWorld()
    const machine = new MockMachine()
    const { commit } = canopeeFacts(world)
    const destination = folder(`${MOCK_PROJECTS}/canopee-arbre`)

    await new MockWorktrees(machine, world, instantClock).add({
      repository: CANOPEE,
      destination,
      start: { kind: "new-branch", branch: branch("feat/arbre"), commit },
    })

    expect(
      await new MockRepositoryLocator(machine, world, instantClock).inspect(
        destination
      )
    ).toMatchObject({
      ok: true,
      value: {
        name: "canopee-arbre",
        head: { kind: "branch", name: "feat/arbre" },
      },
    })
    expect(world.repository(destination).commits).toEqual(
      world.repository(CANOPEE).commits
    )
    expect(world.repository(CANOPEE).localBranch("feat/arbre")?.tip).toBe(
      commit
    )
  })

  it("lists the same work trees from a linked work tree as from the main one", async () => {
    const world = new MockGitWorld()
    const worktrees = new MockWorktrees(new MockMachine(), world, instantClock)
    const { commit } = canopeeFacts(world)
    const destination = folder(`${MOCK_PROJECTS}/canopee-arbre`)
    const added = await worktrees.add({
      repository: CANOPEE,
      destination,
      start: { kind: "detached", commit },
    })
    if (!added.ok) throw new Error("fixture")

    expect(await worktrees.list(added.value.path)).toEqual(
      await worktrees.list(CANOPEE)
    )
  })

  it("says a branch or a commit that is gone is missing", async () => {
    const worktrees = new MockWorktrees(
      new MockMachine(),
      new MockGitWorld(),
      instantClock
    )
    const destination = folder(`${MOCK_PROJECTS}/canopee-arbre`)

    expect(
      await worktrees.add({
        repository: CANOPEE,
        destination,
        start: { kind: "branch", branch: branch("disparue") },
      })
    ).toMatchObject({ ok: false, error: { kind: "start-missing" } })
    expect(
      await worktrees.add({
        repository: CANOPEE,
        destination,
        start: { kind: "detached", commit: "0".repeat(40) },
      })
    ).toMatchObject({ ok: false, error: { kind: "start-missing" } })
  })

  it("frees the folder of a removed work tree and forgets its history", async () => {
    const world = new MockGitWorld()
    const machine = new MockMachine()
    const { commit } = canopeeFacts(world)
    const destination = folder(`${MOCK_PROJECTS}/canopee-arbre`)
    const worktrees = new MockWorktrees(machine, world, instantClock)
    const added = await worktrees.add({
      repository: CANOPEE,
      destination,
      start: { kind: "new-branch", branch: branch("feat/arbre"), commit },
    })
    if (!added.ok) throw new Error("fixture")
    writeUntracked(world, added.value.path)
    const linked = world.repository(added.value.path)

    await worktrees.remove({
      repository: CANOPEE,
      worktree: added.value.path,
      force: true,
    })

    expect(machine.isOccupied(destination)).toBe(false)
    expect(world.repository(added.value.path)).not.toBe(linked)
    expect(world.linkedWorktreeHolding(CANOPEE, "feat/arbre")).toBeNull()
    expect(world.repository(CANOPEE).localBranch("feat/arbre")?.tip).toBe(
      commit
    )
  })

  it("rejects a path that is no work tree of the repository as not found", async () => {
    const worktrees = new MockWorktrees(
      new MockMachine(),
      new MockGitWorld(),
      instantClock
    )

    await expect(
      worktrees.remove({
        repository: CANOPEE,
        worktree: MOCK_REPOSITORIES.lanterne.path,
        force: false,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("takes the time it is given", async () => {
    const waits: number[] = []
    const world = new MockGitWorld()
    const { commit } = canopeeFacts(world)
    const worktrees = new MockWorktrees(
      new MockMachine(),
      world,
      {
        sleep: (milliseconds) => {
          waits.push(milliseconds)
          return Promise.resolve()
        },
      },
      { list: 10, add: 20, remove: 30 }
    )

    await worktrees.list(CANOPEE)
    const added = await worktrees.add({
      repository: CANOPEE,
      destination: folder(`${MOCK_PROJECTS}/canopee-arbre`),
      start: { kind: "detached", commit },
    })
    if (!added.ok) throw new Error("fixture")
    await worktrees.remove({
      repository: CANOPEE,
      worktree: added.value.path,
      force: false,
    })

    expect(waits).toEqual([10, 20, 30])
  })
})
