import { describe, expect, it } from "vitest"

import { MockCommitHistory } from "@/modules/history/infrastructure/mock/mock-commit-history"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"

import { describeCommitterContract } from "../../application/ports/committer.contract"
import { MockCommitter } from "./mock-committer"

const CANOPEE = fictionalRepository("canopee")
const BROUILLON = fictionalRepository("brouillon")
const NOW = new Date("2026-03-02T10:00:00Z")
const MESSAGE = { summary: "Add the tab strip", description: "" }

describeCommitterContract(() => ({
  committer: new MockCommitter(new MockGitWorld(), instantClock, () => NOW),
  staged: CANOPEE,
  clean: fictionalRepository("gitzourite"),
  unborn: BROUILLON,
  conflicted: fictionalRepository("lanterne"),
  refusedMessage: { summary: "WIP tabs", description: "" },
}))

describe("MockCommitter", () => {
  function setUp() {
    const world = new MockGitWorld()
    return {
      world,
      committer: new MockCommitter(world, instantClock, () => NOW),
      history: new MockCommitHistory(world, instantClock),
    }
  }

  it("moves HEAD's branch to the new commit, which the history shows first", async () => {
    const { world, committer, history } = setUp()
    const before = world.repository(CANOPEE).headSha

    const outcome = await committer.commit(CANOPEE, {
      message: MESSAGE,
      amend: false,
    })

    if (!outcome.ok) throw new Error("refused")
    const page = await history.page(
      CANOPEE,
      { text: "", remotes: true, tags: true },
      0
    )
    expect(page.commits[0]).toMatchObject({
      sha: outcome.value.sha,
      parents: [before],
      subject: "Add the tab strip",
      committer: { name: "Vous", date: NOW },
    })
    expect(world.repository(CANOPEE).workTree.staged).toEqual([])
  })

  it("keeps the author and parents of an amended commit, with the staged files added", async () => {
    const { world, committer } = setUp()
    const repository = world.repository(CANOPEE)
    const replaced = repository.commit(repository.headSha ?? "")

    const outcome = await committer.commit(CANOPEE, {
      message: MESSAGE,
      amend: true,
    })

    if (!outcome.ok || replaced === undefined) throw new Error("refused")
    const amended = repository.commit(outcome.value.sha)
    expect(amended?.author).toEqual(replaced.author)
    expect(amended?.parents).toEqual(replaced.parents)
    expect(amended?.files.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        ...replaced.files.map(({ path }) => path),
        "src/modules/onglets/tab-strip.tsx",
      ])
    )
  })

  it("starts the branch of a repository with no commit", async () => {
    const { world, committer } = setUp()
    const repository = world.repository(BROUILLON)
    repository.workTree.write({
      status: "untracked",
      path: "README.md",
      oldPath: null,
      diff: { kind: "text", hunks: [], truncated: false },
    })
    repository.workTree.stageAll()

    const outcome = await committer.commit(BROUILLON, {
      message: { summary: "Initial commit", description: "" },
      amend: false,
    })

    if (!outcome.ok) throw new Error("refused")
    expect(repository.head).toEqual({ kind: "branch", name: "main" })
    expect(repository.localBranch("main")?.tip).toBe(outcome.value.sha)
    expect(repository.commit(outcome.value.sha)?.parents).toEqual([])
  })

  it("says a commit some remote branch holds is pushed", async () => {
    const { committer } = setUp()

    expect(
      await committer.lastCommit(fictionalRepository("gitzourite"))
    ).toMatchObject({ pushed: false })
    expect(
      await committer.lastCommit(fictionalRepository("lanterne"))
    ).toMatchObject({ pushed: true })
  })
})
