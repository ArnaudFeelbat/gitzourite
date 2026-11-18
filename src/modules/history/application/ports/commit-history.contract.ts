import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import {
  DEFAULT_HISTORY_QUERY,
  type HistoryQuery,
} from "../../domain/history-query"
import type { CommitHistory } from "./commit-history"

export interface CommitHistoryFixture {
  readonly history: CommitHistory
  /** A repository with more commits than one page holds. */
  readonly repository: RepositoryPath
  /** A repository with no commit yet. */
  readonly empty: RepositoryPath
  /** A commit only a remote branch reaches. */
  readonly remoteOnly: CommitSha
  /** A word in one commit's message, and that commit. */
  readonly search: { readonly text: string; readonly sha: CommitSha }
  /** The branch HEAD is on in `repository`. */
  readonly headBranch: string
}

const LOCAL_ONLY: HistoryQuery = {
  remotes: false,
  tags: false,
  text: "",
}

/** What every CommitHistory must do, whatever reads git behind it. */
export function describeCommitHistoryContract(
  createFixture: () => CommitHistoryFixture
): void {
  describe("CommitHistory contract", () => {
    it("reads the history a page at a time, without overlap", async () => {
      const { history, repository } = createFixture()

      const first = await history.page(repository, DEFAULT_HISTORY_QUERY, 0)
      const second = await history.page(
        repository,
        DEFAULT_HISTORY_QUERY,
        first.commits.length
      )

      expect(first.hasMore).toBe(true)
      expect(first.commits.length).toBeGreaterThan(0)
      expect(second.commits.length).toBeGreaterThan(0)
      const firstShas = new Set(first.commits.map(({ sha }) => sha))
      expect(second.commits.some(({ sha }) => firstShas.has(sha))).toBe(false)
    })

    it("follows the remote branches only when asked to", async () => {
      const { history, repository, remoteOnly } = createFixture()
      const everything = async (query: HistoryQuery) => {
        const shas: CommitSha[] = []
        for (let more = true; more;) {
          const page = await history.page(repository, query, shas.length)
          shas.push(...page.commits.map(({ sha }) => sha))
          more = page.hasMore
        }
        return shas
      }

      expect(await everything(LOCAL_ONLY)).not.toContain(remoteOnly)
      expect(await everything({ ...LOCAL_ONLY, remotes: true })).toContain(
        remoteOnly
      )
    })

    it("finds a commit by a word of its message, in any case", async () => {
      const { history, repository, search } = createFixture()

      const page = await history.page(
        repository,
        { ...DEFAULT_HISTORY_QUERY, text: search.text.toUpperCase() },
        0
      )

      expect(page.commits.map(({ sha }) => sha)).toContain(search.sha)
    })

    it("reads no commit in a repository that has none", async () => {
      const { history, empty } = createFixture()

      expect(await history.page(empty, DEFAULT_HISTORY_QUERY, 0)).toEqual({
        commits: [],
        hasMore: false,
      })
    })

    it("names HEAD's branch among the refs", async () => {
      const { history, repository, headBranch } = createFixture()

      const { head, refs } = await history.refs(repository)

      expect(head).toMatchObject({ kind: "branch", name: headBranch })
      expect(refs).toContainEqual(
        expect.objectContaining({ kind: "local-branch", name: headBranch })
      )
    })
  })
}
