import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { CommitMessage } from "../../domain/commit-message"
import type { Committer } from "./committer"

export interface CommitterFixture {
  readonly committer: Committer
  /** A repository with commits and staged changes. */
  readonly staged: RepositoryPath
  /** A repository with commits and nothing staged. */
  readonly clean: RepositoryPath
  /** A repository with no commit yet. */
  readonly unborn: RepositoryPath
  /** A repository with unmerged files. */
  readonly conflicted: RepositoryPath
  /** A message a hook of `staged` refuses. */
  readonly refusedMessage: CommitMessage
}

const MESSAGE: CommitMessage = {
  summary: "Add the tab strip",
  description: "Tabs can be reordered.\n\nThey keep their scroll.",
}

/** What every Committer must do, whatever runs git behind it. */
export function describeCommitterContract(
  createFixture: () => CommitterFixture
): void {
  describe("Committer contract", () => {
    it("commits what is staged, and that commit is now the last one", async () => {
      const { committer, staged } = createFixture()

      const outcome = await committer.commit(staged, {
        message: MESSAGE,
        amend: false,
      })

      if (!outcome.ok) throw new Error(`refused: ${outcome.error.kind}`)
      expect(parseCommitSha(outcome.value.sha)).toBe(outcome.value.sha)
      expect(await committer.lastCommit(staged)).toEqual({
        sha: outcome.value.sha,
        message: `${MESSAGE.summary}\n\n${MESSAGE.description}`,
        pushed: false,
      })
    })

    it("refuses a commit with nothing staged", async () => {
      const { committer, clean } = createFixture()

      expect(
        await committer.commit(clean, { message: MESSAGE, amend: false })
      ).toEqual({ ok: false, error: { kind: "nothing-to-commit" } })
    })

    it("amends the last commit's message with nothing staged", async () => {
      const { committer, clean } = createFixture()
      const before = await committer.lastCommit(clean)

      const outcome = await committer.commit(clean, {
        message: { summary: "Reworded", description: "" },
        amend: true,
      })

      if (!outcome.ok) throw new Error(`refused: ${outcome.error.kind}`)
      expect(outcome.value.sha).not.toBe(before?.sha)
      expect(await committer.lastCommit(clean)).toMatchObject({
        sha: outcome.value.sha,
        message: "Reworded",
      })
    })

    it("has nothing to amend, nor a last commit, on a branch with no commit", async () => {
      const { committer, unborn } = createFixture()

      expect(
        await committer.commit(unborn, { message: MESSAGE, amend: true })
      ).toEqual({ ok: false, error: { kind: "nothing-to-amend" } })
      expect(await committer.lastCommit(unborn)).toBeNull()
    })

    it("reports a hook's refusal with its output", async () => {
      const { committer, staged, refusedMessage } = createFixture()

      expect(
        await committer.commit(staged, {
          message: refusedMessage,
          amend: false,
        })
      ).toMatchObject({
        ok: false,
        error: { kind: "hook-failed", details: expect.any(String) as unknown },
      })
    })

    it("refuses to commit while files are unmerged", async () => {
      const { committer, conflicted } = createFixture()

      expect(
        await committer.commit(conflicted, { message: MESSAGE, amend: true })
      ).toEqual({ ok: false, error: { kind: "unmerged-files" } })
    })
  })
}
