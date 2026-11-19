import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  MockGitWorld,
  type MockGitRepository,
} from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { branch, fictionalRepository } from "@/test/branches"
import { commitSha, commitsHeadLacks } from "@/test/integration"

import { describeHistoryRewriterContract } from "../../application/ports/history-rewriter.contract"
import { MockHistoryRewriter } from "./mock-history-rewriter"

const GITZOURITE = fictionalRepository("gitzourite")
const CANOPEE = fictionalRepository("canopee")
const ATELIER = fictionalRepository("atelier")
const LANTERNE = fictionalRepository("lanterne")
const NOW = new Date("2026-03-02T10:00:00Z")

/** HEAD's first-parent line, HEAD first. */
function firstParentLine(repository: MockGitRepository): readonly MockCommit[] {
  const line: MockCommit[] = []
  for (
    let commit = repository.commit(repository.headSha ?? "");
    commit !== undefined;
    commit = repository.commit(commit.parents[0] ?? "")
  ) {
    line.push(commit)
  }
  return line
}

/** The commits of HEAD's line above its newest merge, HEAD first. */
function aboveMerges(repository: MockGitRepository): readonly MockCommit[] {
  const line = firstParentLine(repository)
  const merge = line.findIndex(({ parents }) => parents.length > 1)
  return merge === -1 ? line : line.slice(0, merge)
}

function at<Value>(values: readonly Value[], index: number): Value {
  const value = values[index]
  if (value === undefined) throw new Error("fixture")
  return value
}

function setUp() {
  const world = new MockGitWorld()
  return {
    world,
    repository: world.repository(GITZOURITE),
    rewriter: new MockHistoryRewriter(world, instantClock, () => NOW),
  }
}

describeHistoryRewriterContract(() => {
  const { world, repository, rewriter } = setUp()
  const line = firstParentLine(repository)
  const merge = line.findIndex(({ parents }) => parents.length > 1)
  const atelier = world.repository(ATELIER)
  const atelierHead = atelier.headSha ?? ""
  atelier.setOperation({
    kind: "revert",
    originalHead: atelierHead,
    current: atelierHead,
  })
  return {
    rewriter,
    repository: GITZOURITE,
    branch: branch("develop"),
    head: commitSha(at(line, 0).sha),
    below: commitSha(at(aboveMerges(repository), 1).sha),
    offBranch: commitSha(at(commitsHeadLacks(repository), 0).sha),
    behindMerge: commitSha(at(line, merge + 1).sha),
    pushed: {
      repository: CANOPEE,
      branch: branch("feat/onglets"),
      commit: commitSha(world.repository(CANOPEE).headSha ?? ""),
    },
    detached: {
      repository: LANTERNE,
      commit: commitSha(world.repository(LANTERNE).headSha ?? ""),
    },
    busy: {
      repository: ATELIER,
      branch: branch("develop"),
      commit: commitSha(atelierHead),
    },
  }
})

describe("MockHistoryRewriter", () => {
  it("reads the whole message of the commit", async () => {
    const { repository, rewriter } = setUp()
    const commit = at(aboveMerges(repository), 0)

    const target = await rewriter.rewordTarget(
      GITZOURITE,
      commitSha(commit.sha)
    )

    expect(target).toEqual({
      ok: true,
      value: {
        message:
          commit.body === ""
            ? commit.subject
            : `${commit.subject}\n\n${commit.body}`,
        pushed: false,
      },
    })
  })

  it("rewrites the commit and HEAD's commits above it, files and authors kept", async () => {
    const { repository, rewriter } = setUp()
    const [head, below] = aboveMerges(repository)
    if (head === undefined || below === undefined) throw new Error("fixture")

    const rewritten = await rewriter.reword(GITZOURITE, {
      branch: branch("develop"),
      commit: commitSha(below.sha),
      message: { summary: "Say it better", description: "Because." },
    })

    const tip = repository.localBranch("develop")?.tip ?? ""
    const newHead = repository.commit(tip)
    const newBelow = repository.commit(newHead?.parents[0] ?? "")
    expect(rewritten).toEqual({ ok: true, value: { head: tip } })
    expect(newBelow).toMatchObject({
      parents: below.parents,
      subject: "Say it better",
      body: "Because.",
      author: below.author,
      files: below.files,
      committer: { name: "Vous", date: NOW },
    })
    expect(newHead).toMatchObject({
      subject: head.subject,
      body: head.body,
      author: head.author,
      files: head.files,
    })
    expect(tip).not.toBe(head.sha)
  })

  it("answers not-found for a commit the repository does not have", async () => {
    const { rewriter } = setUp()

    await expect(
      rewriter.rewordTarget(GITZOURITE, commitSha("f".repeat(40)))
    ).rejects.toMatchObject({ kind: "not-found" })
  })
})
