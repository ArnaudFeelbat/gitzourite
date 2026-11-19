import { describe, expect, it } from "vitest"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { Reverter } from "./reverter"

/** A repository, and a commit HEAD holds. */
interface RevertCase {
  readonly repository: RepositoryPath
  readonly commit: CommitSha
}

export interface ReverterFixture {
  readonly reverter: Reverter
  readonly repository: RepositoryPath
  /** A commit HEAD holds whose revert applies cleanly. */
  readonly clean: CommitSha
  /** A commit HEAD holds whose revert conflicts with later changes. */
  readonly conflicting: CommitSha
  /** A commit whose changes HEAD does not hold: nothing to undo. */
  readonly empty: CommitSha
  /** A merge commit HEAD holds, reverted against its first parent. */
  readonly merge: CommitSha
  /** With an operation stopped in progress. */
  readonly busy: RevertCase
  /** With local changes a revert would overwrite. */
  readonly dirty: RevertCase
}

/** What every Reverter must do, whatever runs git behind it. */
export function describeReverterContract(
  createFixture: () => ReverterFixture
): void {
  describe("Reverter contract", () => {
    it("undoes a commit in a new commit on HEAD", async () => {
      const { reverter, repository, clean } = createFixture()

      expect(await reverter.revert(repository, clean)).toEqual({
        ok: true,
        value: { kind: "done", head: expect.any(String) as unknown },
      })
    })

    it("reverts a merge commit", async () => {
      const { reverter, repository, merge } = createFixture()

      expect(await reverter.revert(repository, merge)).toEqual({
        ok: true,
        value: { kind: "done", head: expect.any(String) as unknown },
      })
    })

    it("stops on conflicts, listing them", async () => {
      const { reverter, repository, conflicting } = createFixture()

      expect(await reverter.revert(repository, conflicting)).toMatchObject({
        ok: true,
        value: {
          kind: "conflicted",
          conflicts: [{ path: expect.any(String) as unknown }],
        },
      })
    })

    it("says there is nothing to undo", async () => {
      const { reverter, repository, empty } = createFixture()

      expect(await reverter.revert(repository, empty)).toMatchObject({
        ok: false,
        error: { kind: "nothing-to-commit" },
      })
    })

    it("waits for the operation in progress", async () => {
      const { reverter, busy } = createFixture()

      expect(await reverter.revert(busy.repository, busy.commit)).toMatchObject(
        { ok: false, error: { kind: "operation-in-progress" } }
      )
    })

    it("refuses to overwrite local changes", async () => {
      const { reverter, dirty } = createFixture()

      expect(
        await reverter.revert(dirty.repository, dirty.commit)
      ).toMatchObject({ ok: false, error: { kind: "would-overwrite" } })
    })
  })
}
