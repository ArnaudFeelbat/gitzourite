import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { branch, fictionalRepository } from "@/test/branches"
import { commitSha } from "@/test/integration"

import { describeConflictResolverContract } from "../../application/ports/conflict-resolver.contract"
import { MockConflictResolver } from "./mock-conflict-resolver"
import { stopsWhenReverted } from "./mock-integration"
import { MockMerger } from "./mock-merger"
import { MockReverter } from "./mock-reverter"

const LANTERNE = fictionalRepository("lanterne")
const GITZOURITE = fictionalRepository("gitzourite")
const NOW = new Date("2026-03-02T10:00:00Z")
// lanterne's seeded conflicts, by path.
const LANTERNE_CONFLICTS = [
  "docs/guide-en.md",
  "package.json",
  "src/app/app-toolbar.tsx",
]

describeConflictResolverContract(() => ({
  resolver: new MockConflictResolver(new MockGitWorld(), instantClock),
  busy: LANTERNE,
  operation: "cherry-pick",
  conflicts: LANTERNE_CONFLICTS,
  idle: GITZOURITE,
}))

describe("MockConflictResolver", () => {
  function setUp() {
    const world = new MockGitWorld()
    return {
      world,
      resolver: new MockConflictResolver(world, instantClock, () => NOW),
      merger: new MockMerger(world, instantClock, () => NOW),
    }
  }

  async function resolveAll(
    resolver: MockConflictResolver,
    path: typeof LANTERNE,
    files: readonly string[]
  ) {
    for (const file of files) {
      await resolver.markResolved(path, file)
    }
  }

  it("stages a resolved file", async () => {
    const { world, resolver } = setUp()

    await resolver.markResolved(LANTERNE, "docs/guide-en.md")

    expect(
      world.repository(LANTERNE).workTree.change("staged", "docs/guide-en.md")
    ).toMatchObject({ status: "added" })
  })

  it("continues lanterne's cherry-pick into one commit on its detached HEAD", async () => {
    const { world, resolver } = setUp()
    const repository = world.repository(LANTERNE)
    const { operation } = repository
    if (operation?.kind !== "cherry-pick") throw new Error("fixture")
    const picked = repository.commit(operation.current)
    const before = repository.headSha
    await resolveAll(resolver, LANTERNE, LANTERNE_CONFLICTS)

    const outcome = await resolver.continue(LANTERNE)

    const head = repository.headSha
    expect(outcome).toEqual({ ok: true, value: { kind: "done", head } })
    expect(repository.head).toEqual({ kind: "detached", sha: head })
    expect(repository.commit(head ?? "")).toMatchObject({
      parents: [before],
      subject: picked?.subject,
      author: picked?.author,
    })
    expect(repository.workTree.staged).toEqual([])
  })

  it("aborts lanterne's cherry-pick, leaving HEAD and dropping what was staged", async () => {
    const { world, resolver } = setUp()
    const repository = world.repository(LANTERNE)
    const before = repository.head

    await resolver.abort(LANTERNE)

    expect(repository.head).toEqual(before)
    expect(repository.workTree.conflicted).toEqual([])
    expect(repository.workTree.staged).toEqual([])
    expect(repository.operation).toBeNull()
  })

  it("aborts a cherry-pick sequence back to the HEAD it started from", async () => {
    const { world, resolver } = setUp()
    const repository = world.repository(GITZOURITE)
    const start = repository.headSha ?? ""
    repository.advanceHead(repository.localBranch("main")?.tip ?? "")
    repository.setOperation({
      kind: "cherry-pick",
      originalHead: start,
      current: start,
      remaining: [],
      recordOrigin: false,
    })

    await resolver.abort(GITZOURITE)

    expect(repository.localBranch("develop")?.tip).toBe(start)
  })

  /** A revert of a commit changing package.json, stopped on it. */
  async function stoppedRevert(
    world: MockGitWorld
  ): Promise<{ readonly reverted: MockCommit; readonly before: string }> {
    const repository = world.repository(GITZOURITE)
    const before = repository.headSha ?? ""
    const reverted = repository.commits.find(
      (commit) =>
        repository.isAncestor(commit.sha, before) && stopsWhenReverted(commit)
    )
    if (reverted === undefined) throw new Error("fixture")
    await new MockReverter(world, instantClock, () => NOW).revert(
      GITZOURITE,
      commitSha(reverted.sha)
    )
    return { reverted, before }
  }

  it("continues a revert into its commit, with the resolved file", async () => {
    const { world, resolver } = setUp()
    const repository = world.repository(GITZOURITE)
    const { reverted, before } = await stoppedRevert(world)
    expect(await resolver.status(GITZOURITE)).toMatchObject({
      kind: "in-progress",
      operation: "revert",
    })
    await resolver.markResolved(GITZOURITE, "package.json")

    const outcome = await resolver.continue(GITZOURITE)

    const head = repository.headSha
    expect(outcome).toEqual({ ok: true, value: { kind: "done", head } })
    expect(repository.commit(head ?? "")).toMatchObject({
      parents: [before],
      subject: `Revert "${reverted.subject}"`,
    })
    expect(repository.operation).toBeNull()
  })

  it("aborts a revert back to the HEAD it started from", async () => {
    const { world, resolver } = setUp()
    const repository = world.repository(GITZOURITE)
    const { before } = await stoppedRevert(world)

    await resolver.abort(GITZOURITE)

    expect(repository.headSha).toBe(before)
    expect(repository.workTree.conflicted).toEqual([])
    expect(repository.operation).toBeNull()
  })

  it("leaves unmerged files idle with nothing to continue", async () => {
    const { world, resolver } = setUp()
    world
      .repository(GITZOURITE)
      .workTree.setConflicts([{ path: "README.md", kind: "both-modified" }])

    expect(await resolver.status(GITZOURITE)).toEqual({
      kind: "idle",
      conflicts: [{ path: "README.md", kind: "both-modified" }],
    })
    expect(await resolver.markResolved(GITZOURITE, "README.md")).toEqual({
      ok: true,
      value: null,
    })
  })

  it("refuses a squash merge's WIP message when it continues", async () => {
    const { world, resolver, merger } = setUp()
    const repository = world.repository(GITZOURITE)
    const main = repository.localBranch("main")
    if (main === undefined) throw new Error("fixture")
    repository.setLocalBranch({ ...main, name: "feat/conflit-js" })
    await merger.merge(
      GITZOURITE,
      { kind: "local", name: branch("feat/conflit-js") },
      { kind: "squash", message: { summary: "WIP js", description: null } }
    )
    await resolveAll(resolver, GITZOURITE, [
      "package.json",
      "src/app/app-layout.tsx",
    ])

    expect(await resolver.continue(GITZOURITE)).toMatchObject({
      ok: false,
      error: { kind: "hook-failed" },
    })
    expect(repository.operation?.kind).toBe("squash-merge")
  })
})
