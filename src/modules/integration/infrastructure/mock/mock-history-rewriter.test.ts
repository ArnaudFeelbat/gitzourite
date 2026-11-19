import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  MockGitWorld,
  type MockGitRepository,
} from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { MOCK_YOU } from "@/shared/infrastructure/mock/mock-commits"
import type { MockFile } from "@/shared/infrastructure/mock/mock-git-types"
import { branch, fictionalRepository } from "@/test/branches"
import { commitSha, commitsHeadLacks } from "@/test/integration"

import { describeHistoryRewriterContract } from "../../application/ports/history-rewriter.contract"
import { MockConflictResolver } from "./mock-conflict-resolver"
import { MOCK_CONFLICTING_FILE } from "./mock-integration"
import { MockHistoryRewriter } from "./mock-history-rewriter"

const GITZOURITE = fictionalRepository("gitzourite")
const CANOPEE = fictionalRepository("canopee")
const ATELIER = fictionalRepository("atelier")
const LANTERNE = fictionalRepository("lanterne")
const BROUILLON = fictionalRepository("brouillon")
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

/**
 * `brouillon`, which has no commit, given a root commit and one on it, on
 * the branch it was born on; answers that branch and the two commits.
 */
function linearHistory(repository: MockGitRepository) {
  const { head } = repository
  if (head.kind !== "unborn") throw new Error("fixture")
  const signature = { ...MOCK_YOU, date: NOW }
  const commits = ["a1", "b2"].map((pair, index) => ({
    sha: pair.repeat(20),
    parents: index === 0 ? [] : ["a1".repeat(20)],
    author: signature,
    committer: signature,
    subject: `Commit ${index}`,
    body: "",
    files: [],
  }))
  for (const commit of commits) {
    repository.addCommit(commit)
    repository.advanceHead(commit.sha)
  }
  const [root, aboveRoot] = commits
  if (root === undefined || aboveRoot === undefined) throw new Error("fixture")
  return { branch: head.branch, root: root.sha, aboveRoot: aboveRoot.sha }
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
  const linear = linearHistory(world.repository(BROUILLON))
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
    linear: {
      repository: BROUILLON,
      branch: branch(linear.branch),
      root: commitSha(linear.root),
      aboveRoot: commitSha(linear.aboveRoot),
    },
    dirty: {
      repository: CANOPEE,
      branch: branch("feat/onglets"),
      commit: commitSha(world.repository(CANOPEE).headSha ?? ""),
    },
  }
})

describe("MockHistoryRewriter", () => {
  it("reads the whole message of the commit", async () => {
    const { repository, rewriter } = setUp()
    const commit = at(aboveMerges(repository), 0)

    const target = await rewriter.rewriteTarget(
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
      rewriter.rewriteTarget(GITZOURITE, commitSha("f".repeat(40)))
    ).rejects.toMatchObject({ kind: "not-found" })
  })

  it("drops a commit, the ones above it replayed with their files and authors", async () => {
    const { repository, rewriter } = setUp()
    const [head, below] = aboveMerges(repository)
    if (head === undefined || below === undefined) throw new Error("fixture")

    const dropped = await rewriter.drop(GITZOURITE, {
      branch: branch("develop"),
      commit: commitSha(below.sha),
    })

    const tip = repository.localBranch("develop")?.tip ?? ""
    expect(dropped).toEqual({ ok: true, value: { kind: "done", head: tip } })
    expect(repository.commit(tip)).toMatchObject({
      parents: below.parents,
      subject: head.subject,
      author: head.author,
      files: head.files,
      committer: { name: "Vous", date: NOW },
    })
  })

  it("stops a drop on a later commit changing the same file, which an abort puts back", async () => {
    const { world, repository, rewriter } = setUp()
    const [first, second] = sameFileCommits(repository)
    const resolver = new MockConflictResolver(world, instantClock, () => NOW)

    const stopped = await rewriter.drop(GITZOURITE, {
      branch: branch("develop"),
      commit: commitSha(first.sha),
    })

    expect(stopped).toEqual({
      ok: true,
      value: {
        kind: "conflicted",
        conflicts: [{ path: SHARED_FILE.path, kind: "both-modified" }],
      },
    })
    expect(await resolver.status(GITZOURITE)).toMatchObject({
      kind: "in-progress",
      operation: "rebase",
    })
    expect(await resolver.abort(GITZOURITE)).toEqual({ ok: true, value: null })
    expect(repository.localBranch("develop")?.tip).toBe(second.sha)
  })

  it("moves a commit below its parent, and continues a stop once resolved", async () => {
    const { world, repository, rewriter } = setUp()
    const [first, second] = sameFileCommits(repository)
    const resolver = new MockConflictResolver(world, instantClock, () => NOW)

    const stopped = await rewriter.moveDown(GITZOURITE, {
      branch: branch("develop"),
      commit: commitSha(second.sha),
    })
    await resolver.markResolved(GITZOURITE, SHARED_FILE.path)
    const continued = await resolver.continue(GITZOURITE)

    const tip = repository.localBranch("develop")?.tip ?? ""
    const newHead = repository.commit(tip)
    const newBelow = repository.commit(newHead?.parents[0] ?? "")
    expect(stopped).toMatchObject({ ok: true, value: { kind: "conflicted" } })
    expect(continued).toEqual({ ok: true, value: { kind: "done", head: tip } })
    expect(newHead?.subject).toBe(first.subject)
    expect(newBelow?.subject).toBe(second.subject)
    expect(newBelow?.parents).toEqual(first.parents)
  })

  it("refuses a commit sitting on a merge", async () => {
    const { repository, rewriter } = setUp()
    const above = aboveMerges(repository)
    const onMerge = at(above, above.length - 1)

    expect(
      await rewriter.moveDown(GITZOURITE, {
        branch: branch("develop"),
        commit: commitSha(onMerge.sha),
      })
    ).toEqual({ ok: false, error: { kind: "merge-in-range", details: null } })
  })
})

/** The file both commits `sameFileCommits` adds change. */
const SHARED_FILE: MockFile = {
  status: "modified",
  path: MOCK_CONFLICTING_FILE,
  oldPath: null,
  additions: null,
  deletions: null,
  diff: { kind: "binary" },
}

/**
 * Two commits added on `develop`, the older then the newer, both changing
 * `SHARED_FILE`: replaying one without, or before, the other stops.
 */
function sameFileCommits(
  repository: MockGitRepository
): readonly [MockCommit, MockCommit] {
  const signature = { ...MOCK_YOU, date: NOW }
  const added: MockCommit[] = []
  for (const pair of ["c3", "d4"]) {
    const commit: MockCommit = {
      sha: pair.repeat(20),
      parents: [repository.headSha ?? ""],
      author: signature,
      committer: signature,
      subject: `Change the shared file (${pair})`,
      body: "",
      files: [SHARED_FILE],
    }
    repository.addCommit(commit)
    repository.advanceHead(commit.sha)
    added.push(commit)
  }
  const [first, second] = added
  if (first === undefined || second === undefined) throw new Error("fixture")
  return [first, second]
}
