import { describe, expect, it } from "vitest"

import type { GitHubRepository } from "../../domain/github-repository"
import type { AllowedMergeMethods, MergeRequest } from "../../domain/merge"
import type { PullRequestMerger } from "./pull-request-merger"

/** A merge asked of a repository. */
interface MergeCase {
  readonly repository: GitHubRepository
  readonly request: MergeRequest
}

export interface PullRequestMergerFixture {
  /** Signed in. */
  readonly merger: PullRequestMerger
  /** A repository, and the methods its settings allow. */
  readonly settings: {
    readonly repository: GitHubRepository
    readonly allowed: AllowedMergeMethods
  }
  /** A merge GitHub makes, deleting the source branch. */
  readonly mergeable: MergeCase
  /** A pull request that conflicts with its target. */
  readonly conflicting: MergeCase
  /** A pull request a branch protection rule holds back. */
  readonly guarded: MergeCase
  /** A head older than the branch's. */
  readonly stale: MergeCase
  /** A method the repository's settings disable. */
  readonly disallowed: MergeCase
  /** A pull request that does not exist. */
  readonly missing: MergeCase
  /** The same merger, with no token. */
  readonly signedOut: PullRequestMerger
}

/** What every PullRequestMerger must do, whatever answers behind it. */
export function describePullRequestMergerContract(
  createFixture: () => PullRequestMergerFixture
): void {
  describe("PullRequestMerger contract", () => {
    it("reads which methods the repository allows", async () => {
      const { merger, settings } = createFixture()

      expect(await merger.allowedMethods(settings.repository)).toEqual(
        settings.allowed
      )
    })

    it("merges, deleting the source branch when asked", async () => {
      const { merger, mergeable } = createFixture()

      expect(
        await merger.merge(mergeable.repository, mergeable.request)
      ).toEqual({
        ok: true,
        value: {
          sha: expect.stringMatching(/^[0-9a-f]{40}$/) as unknown,
          sourceBranch: "deleted",
        },
      })
    })

    it("keeps the source branch unless asked", async () => {
      const { merger, mergeable } = createFixture()

      expect(
        await merger.merge(mergeable.repository, {
          ...mergeable.request,
          deleteSourceBranch: null,
        })
      ).toMatchObject({ ok: true, value: { sourceBranch: "kept" } })
    })

    it.each([
      ["conflicting", "not-mergeable"],
      ["guarded", "branch-protected"],
      ["stale", "head-moved"],
      ["disallowed", "method-not-allowed"],
    ] as const)("refuses a %s merge as %s", async (situation, kind) => {
      const fixture = createFixture()
      const { repository, request } = fixture[situation]

      expect(await fixture.merger.merge(repository, request)).toMatchObject({
        ok: false,
        error: { kind },
      })
    })

    it("answers not-found for a pull request that does not exist", async () => {
      const { merger, missing } = createFixture()

      await expect(
        merger.merge(missing.repository, missing.request)
      ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
    })

    it("answers unauthorized without a token", async () => {
      const { signedOut, mergeable } = createFixture()

      await expect(
        signedOut.merge(mergeable.repository, mergeable.request)
      ).rejects.toMatchObject({ name: "GatewayError", kind: "unauthorized" })
    })
  })
}
