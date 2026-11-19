import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  MockGitWorld,
  type MockGitRepository,
} from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { fictionalRepository } from "@/test/branches"
import { commitSha, commitsHeadLacks } from "@/test/integration"

import { describeReverterContract } from "../../application/ports/reverter.contract"
import { stopsWhenReverted } from "./mock-integration"
import { MockReverter } from "./mock-reverter"

const GITZOURITE = fictionalRepository("gitzourite")
const CANOPEE = fictionalRepository("canopee")
const LANTERNE = fictionalRepository("lanterne")
const NOW = new Date("2026-03-02T10:00:00Z")

/** The commits HEAD holds, newest first. */
function held(repository: MockGitRepository): readonly MockCommit[] {
  const head = repository.headSha ?? ""
  return repository.commits.filter(({ sha }) =>
    repository.isAncestor(sha, head)
  )
}

/** Commits HEAD holds, no merge, whose revert applies cleanly. */
function cleanReverts(repository: MockGitRepository): readonly MockCommit[] {
  return held(repository).filter(
    (commit) => commit.parents.length === 1 && !stopsWhenReverted(commit)
  )
}

function first<Value>(values: readonly Value[]): Value {
  const [value] = values
  if (value === undefined) throw new Error("fixture")
  return value
}

describeReverterContract(() => {
  const world = new MockGitWorld()
  const repository = world.repository(GITZOURITE)
  return {
    reverter: new MockReverter(world, instantClock, () => NOW),
    repository: GITZOURITE,
    clean: commitSha(first(cleanReverts(repository)).sha),
    conflicting: commitSha(
      first(held(repository).filter(stopsWhenReverted)).sha
    ),
    empty: commitSha(first(commitsHeadLacks(repository)).sha),
    merge: commitSha(
      first(
        held(repository).filter(
          (commit) => commit.parents.length > 1 && !stopsWhenReverted(commit)
        )
      ).sha
    ),
    busy: {
      repository: LANTERNE,
      commit: commitSha(first(cleanReverts(world.repository(LANTERNE))).sha),
    },
    dirty: {
      repository: CANOPEE,
      commit: commitSha(first(cleanReverts(world.repository(CANOPEE))).sha),
    },
  }
})

describe("MockReverter", () => {
  function setUp() {
    const world = new MockGitWorld()
    const repository = world.repository(GITZOURITE)
    return {
      repository,
      reverter: new MockReverter(world, instantClock, () => NOW),
    }
  }

  it("commits the commit's changes backwards on HEAD, with git's message", async () => {
    const { repository, reverter } = setUp()
    const before = repository.headSha
    const reverted = first(cleanReverts(repository))

    await reverter.revert(GITZOURITE, commitSha(reverted.sha))

    const last = repository.commit(repository.headSha ?? "")
    expect(last).toMatchObject({
      parents: [before],
      subject: `Revert "${reverted.subject}"`,
      body: `This reverts commit ${reverted.sha}.`,
    })
    expect(last?.files.map(({ path }) => path)).toEqual(
      reverted.files.map(({ path }) => path)
    )
    expect(last?.files.map(({ additions }) => additions)).toEqual(
      reverted.files.map(({ deletions }) => deletions)
    )
    expect(repository.localBranch("develop")?.tip).toBe(last?.sha)
  })

  it("names the first parent a merge commit is reverted against", async () => {
    const { repository, reverter } = setUp()
    const merge = first(
      held(repository).filter(
        (commit) => commit.parents.length > 1 && !stopsWhenReverted(commit)
      )
    )

    await reverter.revert(GITZOURITE, commitSha(merge.sha))

    expect(repository.commit(repository.headSha ?? "")?.body).toBe(
      `This reverts commit ${merge.sha}, reversing\nchanges made to ${merge.parents[0] ?? ""}.`
    )
  })

  it("stops on package.json, the revert in progress", async () => {
    const { repository, reverter } = setUp()
    const conflicting = first(held(repository).filter(stopsWhenReverted))
    const before = repository.headSha

    expect(
      await reverter.revert(GITZOURITE, commitSha(conflicting.sha))
    ).toEqual({
      ok: true,
      value: {
        kind: "conflicted",
        conflicts: [{ path: "package.json", kind: "both-modified" }],
      },
    })
    expect(repository.operation).toEqual({
      kind: "revert",
      originalHead: before,
      current: conflicting.sha,
    })
  })

  it("answers not-found for a commit the repository does not have", async () => {
    const { reverter } = setUp()

    await expect(
      reverter.revert(GITZOURITE, commitSha("f".repeat(40)))
    ).rejects.toMatchObject({ kind: "not-found" })
  })
})
