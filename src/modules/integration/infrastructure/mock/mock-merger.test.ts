import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"

import { describeMergerContract } from "../../application/ports/merger.contract"
import { MockConflictResolver } from "./mock-conflict-resolver"
import { MockMerger } from "./mock-merger"

const GITZOURITE = fictionalRepository("gitzourite")
const NOW = new Date("2026-03-02T10:00:00Z")
// Seeded behind its remote branch, which can fast-forward it.
const BEHIND = "feat/cherry-pick"

/** The world, with HEAD on the branch behind its remote. */
function behindWorld() {
  const world = new MockGitWorld()
  const repository = world.repository(GITZOURITE)
  repository.setHead({ kind: "branch", name: BEHIND })
  return { world, repository }
}

describeMergerContract(() => {
  const { world, repository } = behindWorld()
  const tip = repository.localBranch(BEHIND)?.tip
  const parent = tip === undefined ? undefined : repository.commit(tip)
  const develop = repository.localBranch("develop")
  if (parent?.parents[0] === undefined || develop === undefined) {
    throw new Error("fixture")
  }
  repository.setLocalBranch({
    name: "feat/ancienne",
    tip: parent.parents[0],
    upstream: null,
  })
  repository.setLocalBranch({
    name: "feat/conflit-css",
    tip: develop.tip,
    upstream: null,
  })
  return {
    merger: new MockMerger(world, instantClock, () => NOW),
    repository: GITZOURITE,
    fastForward: { kind: "remote", remote: "origin", name: branch(BEHIND) },
    diverged: { kind: "local", name: branch("develop") },
    merged: { kind: "local", name: branch("feat/ancienne") },
    conflicting: { kind: "local", name: branch("feat/conflit-css") },
    current: { kind: "local", name: branch(BEHIND) },
    refusedMessage: { summary: "WIP onglets", description: null },
    busy: {
      repository: fictionalRepository("lanterne"),
      source: { kind: "local", name: branch("develop") },
    },
    dirty: {
      repository: fictionalRepository("canopee"),
      source: { kind: "local", name: branch("develop") },
    },
  }
})

describe("MockMerger", () => {
  function setUp() {
    const { world, repository } = behindWorld()
    return {
      world,
      repository,
      merger: new MockMerger(world, instantClock, () => NOW),
      resolver: new MockConflictResolver(world, instantClock, () => NOW),
    }
  }

  it("makes a merge commit of HEAD and the source, moving HEAD's branch", async () => {
    const { repository, merger } = setUp()
    const before = repository.headSha
    const develop = repository.localBranch("develop")?.tip

    await merger.merge(
      GITZOURITE,
      { kind: "local", name: branch("develop") },
      { kind: "merge-commit" }
    )

    const head = repository.headSha
    expect(repository.localBranch(BEHIND)?.tip).toBe(head)
    expect(repository.commit(head ?? "")).toMatchObject({
      parents: [before, develop],
      subject: "Merge branch 'develop'",
      committer: { name: "Vous", date: NOW },
    })
  })

  it("squashes into one commit on HEAD alone, with the message given", async () => {
    const { repository, merger } = setUp()
    const before = repository.headSha

    await merger.merge(
      GITZOURITE,
      { kind: "local", name: branch("develop") },
      {
        kind: "squash",
        message: { summary: "Squash develop", description: "All of it." },
      }
    )

    expect(repository.commit(repository.headSha ?? "")).toMatchObject({
      parents: [before],
      subject: "Squash develop",
      body: "All of it.",
    })
  })

  it("fast-forwards HEAD's branch to its remote branch", async () => {
    const { repository, merger } = setUp()
    const remote = repository.remoteBranch("origin", BEHIND)?.tip

    expect(
      await merger.merge(
        GITZOURITE,
        { kind: "remote", remote: "origin", name: branch(BEHIND) },
        { kind: "fast-forward" }
      )
    ).toEqual({ ok: true, value: { kind: "done", head: remote } })
    expect(repository.localBranch(BEHIND)?.tip).toBe(remote)
  })

  it("leaves a conflicting merge in progress, which a continue commits with both parents", async () => {
    const { repository, merger, resolver } = setUp()
    const develop = repository.localBranch("develop")
    if (develop === undefined) throw new Error("fixture")
    repository.setLocalBranch({ ...develop, name: "feat/conflit-css" })
    const before = repository.headSha

    const outcome = await merger.merge(
      GITZOURITE,
      { kind: "local", name: branch("feat/conflit-css") },
      { kind: "merge-commit" }
    )

    expect(outcome).toEqual({
      ok: true,
      value: {
        kind: "conflicted",
        conflicts: [
          { path: "package.json", kind: "both-modified" },
          { path: "src/app/app-layout.tsx", kind: "both-modified" },
        ],
      },
    })
    expect(await resolver.status(GITZOURITE)).toMatchObject({
      kind: "in-progress",
      operation: "merge",
    })
    await resolver.markResolved(GITZOURITE, "package.json")
    await resolver.markResolved(GITZOURITE, "src/app/app-layout.tsx")
    await resolver.continue(GITZOURITE)
    expect(repository.commit(repository.headSha ?? "")).toMatchObject({
      parents: [before, develop.tip],
      subject: "Merge branch 'feat/conflit-css'",
    })
  })

  it("leaves a conflicting squash in progress as a squash merge", async () => {
    const { repository, merger, resolver } = setUp()
    const develop = repository.localBranch("develop")
    if (develop === undefined) throw new Error("fixture")
    repository.setLocalBranch({ ...develop, name: "feat/conflit-css" })

    await merger.merge(
      GITZOURITE,
      { kind: "local", name: branch("feat/conflit-css") },
      { kind: "squash", message: { summary: "Squash", description: null } }
    )

    expect(await resolver.status(GITZOURITE)).toMatchObject({
      kind: "in-progress",
      operation: "squash-merge",
    })
  })

  it("answers not-found for a source gone since the list was read", async () => {
    const { merger } = setUp()

    await expect(
      merger.preview(GITZOURITE, { kind: "local", name: branch("feat/partie") })
    ).rejects.toMatchObject({ kind: "not-found" })
  })
})
