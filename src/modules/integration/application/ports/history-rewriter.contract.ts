import { describe, expect, it } from "vitest"

import type { BranchName } from "@/modules/branches"
import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { HistoryRewriter } from "./history-rewriter"

/** A commit of a repository whose HEAD is on `branch`. */
interface OnBranch {
  readonly repository: RepositoryPath
  readonly branch: BranchName
  readonly commit: CommitSha
}

export interface HistoryRewriterFixture {
  readonly rewriter: HistoryRewriter
  readonly repository: RepositoryPath
  /** The branch checked out in `repository`. */
  readonly branch: BranchName
  /** HEAD's commit, which no remote branch holds. */
  readonly head: CommitSha
  /** A commit below HEAD on its first-parent line, with no merge between. */
  readonly below: CommitSha
  /** A commit HEAD lacks. */
  readonly offBranch: CommitSha
  /** A commit with a merge between it and HEAD. */
  readonly behindMerge: CommitSha
  /** A commit that may be reworded, which a remote branch holds. */
  readonly pushed: OnBranch
  /** A commit of a repository whose HEAD is detached. */
  readonly detached: {
    readonly repository: RepositoryPath
    readonly commit: CommitSha
  }
  /** A commit that may be reworded but for an operation in progress. */
  readonly busy: OnBranch
  /**
   * A repository whose branch, checked out, holds a root commit and one
   * commit on it.
   */
  readonly linear: {
    readonly repository: RepositoryPath
    readonly branch: BranchName
    readonly root: CommitSha
    readonly aboveRoot: CommitSha
  }
  /** A commit that may be dropped but for tracked files with changes. */
  readonly dirty: OnBranch
}

const MESSAGE = { summary: "Say it better", description: "With a reason." }

/** What every HistoryRewriter must do, whatever runs git behind it. */
export function describeHistoryRewriterContract(
  createFixture: () => HistoryRewriterFixture
): void {
  describe("HistoryRewriter contract", () => {
    it("reads the message of a commit that may be reworded", async () => {
      const { rewriter, repository, head } = createFixture()

      expect(await rewriter.rewriteTarget(repository, head)).toEqual({
        ok: true,
        value: { message: expect.any(String) as unknown, pushed: false },
      })
    })

    it("says when a remote branch holds the commit", async () => {
      const { rewriter, pushed } = createFixture()

      expect(
        await rewriter.rewriteTarget(pushed.repository, pushed.commit)
      ).toMatchObject({ ok: true, value: { pushed: true } })
    })

    it("rewords HEAD's commit, and one below it, moving the branch", async () => {
      const { rewriter, repository, branch, head, below } = createFixture()

      for (const commit of [head, below]) {
        expect(
          await rewriter.reword(repository, {
            branch,
            commit,
            message: MESSAGE,
          })
        ).toEqual({
          ok: true,
          value: { head: expect.any(String) as unknown },
        })
      }
    })

    it("refuses a commit off the branch, or behind a merge", async () => {
      const { rewriter, repository, branch, offBranch, behindMerge } =
        createFixture()

      expect(await rewriter.rewriteTarget(repository, offBranch)).toMatchObject(
        {
          ok: false,
          error: { kind: "not-on-branch" },
        }
      )
      expect(
        await rewriter.reword(repository, {
          branch,
          commit: behindMerge,
          message: MESSAGE,
        })
      ).toMatchObject({ ok: false, error: { kind: "merge-in-range" } })
    })

    it("refuses a detached HEAD", async () => {
      const { rewriter, detached } = createFixture()

      expect(
        await rewriter.rewriteTarget(detached.repository, detached.commit)
      ).toMatchObject({ ok: false, error: { kind: "detached-head" } })
    })

    it("waits for the operation in progress", async () => {
      const { rewriter, busy } = createFixture()

      expect(
        await rewriter.reword(busy.repository, {
          branch: busy.branch,
          commit: busy.commit,
          message: MESSAGE,
        })
      ).toMatchObject({ ok: false, error: { kind: "operation-in-progress" } })
    })

    it("drops HEAD's commit, then the one below it, moving the branch", async () => {
      const { rewriter, repository, branch, head, below } = createFixture()

      for (const commit of [head, below]) {
        expect(await rewriter.drop(repository, { branch, commit })).toEqual({
          ok: true,
          value: { kind: "done", head: expect.any(String) as unknown },
        })
      }
    })

    it("moves HEAD's commit below its parent", async () => {
      const { rewriter, repository, branch, head } = createFixture()

      expect(
        await rewriter.moveDown(repository, { branch, commit: head })
      ).toEqual({
        ok: true,
        value: { kind: "done", head: expect.any(String) as unknown },
      })
    })

    it("neither drops the root commit nor moves one onto its place", async () => {
      const { rewriter, linear } = createFixture()
      const { repository, branch } = linear

      expect(
        await rewriter.drop(repository, { branch, commit: linear.root })
      ).toMatchObject({ ok: false, error: { kind: "root-commit" } })
      expect(
        await rewriter.moveDown(repository, {
          branch,
          commit: linear.aboveRoot,
        })
      ).toMatchObject({ ok: false, error: { kind: "root-commit" } })
    })

    it("refuses to drop or move with tracked files changed", async () => {
      const { rewriter, dirty } = createFixture()
      const request = { branch: dirty.branch, commit: dirty.commit }

      expect(await rewriter.drop(dirty.repository, request)).toMatchObject({
        ok: false,
        error: { kind: "dirty-working-tree" },
      })
      expect(await rewriter.moveDown(dirty.repository, request)).toMatchObject({
        ok: false,
        error: { kind: "dirty-working-tree" },
      })
    })

    it("drops or moves only a commit of the branch's own line", async () => {
      const { rewriter, repository, branch, offBranch, behindMerge } =
        createFixture()

      expect(
        await rewriter.drop(repository, { branch, commit: offBranch })
      ).toMatchObject({ ok: false, error: { kind: "not-on-branch" } })
      expect(
        await rewriter.moveDown(repository, { branch, commit: behindMerge })
      ).toMatchObject({ ok: false, error: { kind: "merge-in-range" } })
    })

    it("drops or moves nothing while an operation is in progress", async () => {
      const { rewriter, busy } = createFixture()
      const request = { branch: busy.branch, commit: busy.commit }

      expect(await rewriter.drop(busy.repository, request)).toMatchObject({
        ok: false,
        error: { kind: "operation-in-progress" },
      })
      expect(await rewriter.moveDown(busy.repository, request)).toMatchObject({
        ok: false,
        error: { kind: "operation-in-progress" },
      })
    })

    it("drops or moves nothing once HEAD left the branch the person saw", async () => {
      const { rewriter, repository, head, pushed } = createFixture()
      const request = { branch: pushed.branch, commit: head }

      expect(await rewriter.drop(repository, request)).toMatchObject({
        ok: false,
        error: { kind: "head-moved" },
      })
      expect(await rewriter.moveDown(repository, request)).toMatchObject({
        ok: false,
        error: { kind: "head-moved" },
      })
    })

    it("refuses once HEAD left the branch the person saw", async () => {
      const { rewriter, repository, head, pushed } = createFixture()

      expect(
        await rewriter.reword(repository, {
          branch: pushed.branch,
          commit: head,
          message: MESSAGE,
        })
      ).toMatchObject({ ok: false, error: { kind: "head-moved" } })
    })
  })
}
