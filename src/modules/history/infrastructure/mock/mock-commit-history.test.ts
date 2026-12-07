import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { seededHistory } from "@/test/history"

import { parseRepositoryPath } from "@/modules/repositories/domain/path"
import type { RepositoryPath } from "@/modules/repositories"

import { describeCommitHistoryContract } from "../../application/ports/commit-history.contract"
import { layoutGraph } from "../../domain/lane-layout"
import { DEFAULT_HISTORY_QUERY } from "../../domain/history-query"
import {
  MOCK_FAILING_SEARCH,
  MOCK_PAGE_SIZE,
  MockCommitHistory,
} from "./mock-commit-history"
import type { MockHistory } from "./mock-history"

function repositoryPath(name: string): RepositoryPath {
  const path = parseRepositoryPath(`/Users/vous/Projets/${name}`)
  if (path === null) throw new Error("fixture")
  return path
}

const GITZOURITE = repositoryPath("gitzourite")

function commitTitled(repository: MockHistory, subject: string) {
  const commit = repository.commits.find((each) => each.subject === subject)
  if (commit === undefined) throw new Error(`no commit "${subject}"`)
  return commit
}

function remoteTip(repository: MockHistory, name: string) {
  const ref = repository.refs.refs.find((each) => each.name === name)
  if (ref === undefined) throw new Error(`no ref ${name}`)
  return ref.target
}

function newestStash(repository: MockHistory) {
  const [stash] = repository.stashes
  if (stash === undefined) throw new Error("no stash")
  return { sha: stash.sha, message: stash.subject }
}

describeCommitHistoryContract(() => {
  const repository = seededHistory(GITZOURITE)
  return {
    history: new MockCommitHistory(new MockGitWorld(), instantClock),
    repository: GITZOURITE,
    empty: repositoryPath("brouillon"),
    remoteOnly: remoteTip(repository, "origin/feat/export-pdf"),
    search: {
      text: "vendor the generated",
      sha: commitTitled(repository, "Vendor the generated GitHub schema").sha,
    },
    headBranch: "develop",
    stash: newestStash(repository),
  }
})

describe("MockCommitHistory", () => {
  const history = new MockCommitHistory(new MockGitWorld(), instantClock)

  it("holds a few hundred commits, so paging and scrolling are exercised", () => {
    const { commits } = seededHistory(GITZOURITE)

    expect(commits.length).toBeGreaterThan(MOCK_PAGE_SIZE)
    expect(commits.length).toBeLessThan(MOCK_PAGE_SIZE * 3)
  })

  it("is the same history on every run", () => {
    expect(seededHistory(GITZOURITE).commits[0]?.sha).toBe(
      seededHistory(repositoryPath("gitzourite")).commits[0]?.sha
    )
  })

  it("lists children before their parents, as git log does", () => {
    const { commits } = seededHistory(GITZOURITE)
    const position = new Map(
      commits.map((commit, index) => [commit.sha, index])
    )

    for (const [index, commit] of commits.entries()) {
      for (const parent of commit.parents) {
        expect(position.get(parent)).toBeGreaterThan(index)
      }
    }
  })

  it("has merges, an octopus merge, tags and remote branches", () => {
    const { commits, refs } = seededHistory(GITZOURITE)

    expect(commits.some((commit) => commit.parents.length === 2)).toBe(true)
    expect(commits.some((commit) => commit.parents.length === 4)).toBe(true)
    expect(
      refs.refs.filter(({ kind }) => kind === "tag").length
    ).toBeGreaterThan(2)
    expect(
      refs.refs.filter(({ kind }) => kind === "remote-branch").length
    ).toBeGreaterThan(2)
    expect(layoutGraph(commits).columns).toBeGreaterThan(2)
  })

  it("leaves the commits only tags reach out when tags are hidden", async () => {
    const all = await history.page(GITZOURITE, DEFAULT_HISTORY_QUERY, 0)
    const noTags = await history.page(
      GITZOURITE,
      { ...DEFAULT_HISTORY_QUERY, tags: false },
      0
    )

    // Every tag here is on main, which a branch reaches anyway.
    expect(noTags.commits.length).toBe(all.commits.length)
  })

  it("puts the commit an id prefix names first", async () => {
    const { commits } = seededHistory(GITZOURITE)
    const named = commits[100]
    if (named === undefined) throw new Error("fixture")

    const page = await history.page(
      GITZOURITE,
      { ...DEFAULT_HISTORY_QUERY, text: named.sha.slice(0, 10) },
      0
    )

    expect(page.commits[0]?.sha).toBe(named.sha)
  })

  it("finds commits by their author", async () => {
    const page = await history.page(
      GITZOURITE,
      { ...DEFAULT_HISTORY_QUERY, text: "léa dubois" },
      0
    )

    expect(page.commits.length).toBeGreaterThan(0)
    expect(
      page.commits.every((commit) => commit.author.name === "Léa Dubois")
    ).toBe(true)
  })

  it("marks a detached HEAD in lanterne", async () => {
    const { head } = await history.refs(repositoryPath("lanterne"))

    expect(head.kind).toBe("detached")
  })

  it("fails a search for the failing word, with git's words", async () => {
    await expect(
      history.page(
        GITZOURITE,
        { ...DEFAULT_HISTORY_QUERY, text: MOCK_FAILING_SEARCH },
        0
      )
    ).rejects.toMatchObject({
      kind: "failed",
      details: expect.stringContaining("fatal:") as unknown,
    })
  })

  it("takes the time it is given", async () => {
    const waits: number[] = []
    const slow = new MockCommitHistory(
      new MockGitWorld(),
      {
        sleep: (milliseconds) => {
          waits.push(milliseconds)
          return Promise.resolve()
        },
      },
      { page: 10, refs: 20 }
    )

    await slow.page(GITZOURITE, DEFAULT_HISTORY_QUERY, 0)
    await slow.refs(GITZOURITE)

    expect(waits).toEqual([10, 20])
  })
})
