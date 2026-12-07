import { describe, expect, it } from "vitest"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { StashOperations } from "./stash-operations"

/** A repository, and one of its stashes. */
interface StashIn {
  readonly repository: RepositoryPath
  readonly stash: CommitSha
}

export interface StashOperationsFixture {
  readonly operations: StashOperations
  /** A repository with changes to stash. */
  readonly dirty: RepositoryPath
  /** A repository with no change, and stashes. */
  readonly clean: RepositoryPath
  /** A repository with an operation stopped on conflicts. */
  readonly stopped: RepositoryPath
  /** A repository with no stash. */
  readonly empty: RepositoryPath
  /** A stash that applies without conflict. */
  readonly applies: StashIn
  /** A stash that conflicts in `file`. */
  readonly conflicts: StashIn & { readonly file: string }
  /** A stash whose files the working copy changed too. */
  readonly overwrites: StashIn
  /** An id no stash of `clean` has. */
  readonly gone: CommitSha
}

/** What every StashOperations must do, whatever runs git behind it. */
export function describeStashOperationsContract(
  createFixture: () => StashOperationsFixture
): void {
  describe("StashOperations contract", () => {
    it("stashes the changes of a working copy", async () => {
      const { operations, dirty } = createFixture()

      expect(await operations.push(dirty)).toEqual({ ok: true, value: null })
    })

    it("says there is nothing to stash", async () => {
      const { operations, clean } = createFixture()

      expect(await operations.push(clean)).toMatchObject({
        ok: false,
        error: { kind: "nothing-to-stash" },
      })
    })

    it("refuses to stash while an operation is stopped", async () => {
      const { operations, stopped } = createFixture()

      expect(await operations.push(stopped)).toMatchObject({
        ok: false,
        error: { kind: "operation-in-progress" },
      })
    })

    for (const operation of ["apply", "pop"] as const) {
      it(`brings a stash back (${operation})`, async () => {
        const { operations, applies } = createFixture()

        expect(
          await operations[operation](applies.repository, applies.stash)
        ).toEqual({ ok: true, value: { kind: "applied" } })
      })

      it(`stops on conflicts, naming the files (${operation})`, async () => {
        const { operations, conflicts } = createFixture()

        expect(
          await operations[operation](conflicts.repository, conflicts.stash)
        ).toEqual({
          ok: true,
          value: { kind: "conflicted", conflicts: [conflicts.file] },
        })
      })

      it(`refuses to overwrite local changes, with git's words (${operation})`, async () => {
        const { operations, overwrites } = createFixture()

        expect(
          await operations[operation](overwrites.repository, overwrites.stash)
        ).toMatchObject({
          ok: false,
          error: {
            kind: "would-overwrite",
            details: expect.any(String) as unknown,
          },
        })
      })

      it(`says a stash no longer there is not found (${operation})`, async () => {
        const { operations, clean, gone } = createFixture()

        expect(await operations[operation](clean, gone)).toMatchObject({
          ok: false,
          error: { kind: "not-found" },
        })
      })
    }

    it("pops the newest stash when none is named", async () => {
      const { operations, clean } = createFixture()

      expect(await operations.pop(clean, null)).toMatchObject({ ok: true })
    })

    it("says there is no stash to pop", async () => {
      const { operations, empty } = createFixture()

      expect(await operations.pop(empty, null)).toMatchObject({
        ok: false,
        error: { kind: "not-found" },
      })
    })

    it("drops a stash, which is then gone", async () => {
      const { operations, applies } = createFixture()

      expect(await operations.drop(applies.repository, applies.stash)).toEqual({
        ok: true,
        value: null,
      })
      expect(
        await operations.drop(applies.repository, applies.stash)
      ).toMatchObject({ ok: false, error: { kind: "not-found" } })
    })
  })
}
