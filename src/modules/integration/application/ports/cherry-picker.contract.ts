import { describe, expect, it } from "vitest"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { CherryPicker } from "./cherry-picker"

/** A repository, and a commit HEAD lacks. */
interface PickCase {
  readonly repository: RepositoryPath
  readonly commit: CommitSha
}

export interface CherryPickerFixture {
  readonly picker: CherryPicker
  readonly repository: RepositoryPath
  /** Commits HEAD lacks that apply cleanly. */
  readonly clean: readonly CommitSha[]
  /** A commit HEAD lacks whose changes conflict with HEAD's. */
  readonly conflicting: CommitSha
  /** A commit HEAD holds already. */
  readonly applied: CommitSha
  /** A merge commit, which is never cherry-picked. */
  readonly merge: CommitSha
  /** With an operation stopped in progress. */
  readonly busy: PickCase
  /** With local changes a cherry-pick would overwrite. */
  readonly dirty: PickCase
}

/** What every CherryPicker must do, whatever runs git behind it. */
export function describeCherryPickerContract(
  createFixture: () => CherryPickerFixture
): void {
  describe("CherryPicker contract", () => {
    it("applies commits onto HEAD", async () => {
      const { picker, repository, clean } = createFixture()

      expect(
        await picker.cherryPick(repository, {
          commits: clean,
          recordOrigin: true,
        })
      ).toEqual({
        ok: true,
        value: { kind: "done", head: expect.any(String) as unknown },
      })
    })

    it("stops on conflicts, listing them", async () => {
      const { picker, repository, conflicting } = createFixture()

      expect(
        await picker.cherryPick(repository, {
          commits: [conflicting],
          recordOrigin: false,
        })
      ).toMatchObject({
        ok: true,
        value: {
          kind: "conflicted",
          conflicts: [{ path: expect.any(String) as unknown }],
        },
      })
    })

    it("says HEAD holds every commit's changes already", async () => {
      const { picker, repository, applied } = createFixture()

      expect(
        await picker.cherryPick(repository, {
          commits: [applied],
          recordOrigin: false,
        })
      ).toMatchObject({ ok: false, error: { kind: "nothing-to-commit" } })
    })

    it("never cherry-picks a merge commit", async () => {
      const { picker, repository, merge } = createFixture()

      await expect(
        picker.cherryPick(repository, { commits: [merge], recordOrigin: false })
      ).rejects.toMatchObject({ name: "GatewayError", kind: "failed" })
    })

    it("waits for the operation in progress", async () => {
      const { picker, busy } = createFixture()

      expect(
        await picker.cherryPick(busy.repository, {
          commits: [busy.commit],
          recordOrigin: false,
        })
      ).toMatchObject({ ok: false, error: { kind: "operation-in-progress" } })
    })

    it("refuses to overwrite local changes", async () => {
      const { picker, dirty } = createFixture()

      expect(
        await picker.cherryPick(dirty.repository, {
          commits: [dirty.commit],
          recordOrigin: false,
        })
      ).toMatchObject({ ok: false, error: { kind: "would-overwrite" } })
    })
  })
}
