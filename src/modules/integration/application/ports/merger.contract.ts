import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { MergeSource, SquashMessage } from "../../domain/merge"
import type { Merger } from "./merger"

/** A repository, and a source merging which brings commits in. */
interface MergeCase {
  readonly repository: RepositoryPath
  readonly source: MergeSource
}

export interface MergerFixture {
  readonly merger: Merger
  readonly repository: RepositoryPath
  /** A source HEAD can just move forward to. */
  readonly fastForward: MergeSource
  /** A source with commits HEAD lacks, while HEAD has its own. */
  readonly diverged: MergeSource
  /** A source HEAD holds already. */
  readonly merged: MergeSource
  /** A source whose merge stops on conflicts. */
  readonly conflicting: MergeSource
  /** HEAD's own branch. */
  readonly current: MergeSource
  /** A message the commit hook refuses. */
  readonly refusedMessage: SquashMessage
  /** With an operation stopped in progress. */
  readonly busy: MergeCase
  /** With local changes a merge would overwrite. */
  readonly dirty: MergeCase
}

const MESSAGE: SquashMessage = {
  summary: "Squash the feature",
  description: null,
}

const DONE = {
  ok: true,
  value: { kind: "done", head: expect.any(String) as unknown },
}

/** What every Merger must do, whatever runs git behind it. */
export function describeMergerContract(
  createFixture: () => MergerFixture
): void {
  describe("Merger contract", () => {
    it("previews a fast-forward", async () => {
      const { merger, repository, fastForward } = createFixture()

      const preview = await merger.preview(repository, fastForward)

      expect(preview.fastForward).toBe(true)
      expect(preview.commits).toBeGreaterThan(0)
    })

    it("previews diverged branches", async () => {
      const { merger, repository, diverged } = createFixture()

      const preview = await merger.preview(repository, diverged)

      expect(preview.fastForward).toBe(false)
      expect(preview.commits).toBeGreaterThan(0)
    })

    it("previews nothing to bring in", async () => {
      const { merger, repository, merged } = createFixture()

      expect(await merger.preview(repository, merged)).toEqual({
        commits: 0,
        fastForward: false,
      })
    })

    it("never merges HEAD's branch into itself", async () => {
      const { merger, repository, current } = createFixture()

      await expect(merger.preview(repository, current)).rejects.toMatchObject({
        name: "GatewayError",
        kind: "conflict",
      })
    })

    it("merges with a merge commit", async () => {
      const { merger, repository, diverged } = createFixture()

      expect(
        await merger.merge(repository, diverged, { kind: "merge-commit" })
      ).toEqual(DONE)
    })

    it("squashes into one commit", async () => {
      const { merger, repository, diverged } = createFixture()

      expect(
        await merger.merge(repository, diverged, {
          kind: "squash",
          message: MESSAGE,
        })
      ).toEqual(DONE)
    })

    it("fast-forwards", async () => {
      const { merger, repository, fastForward } = createFixture()

      expect(
        await merger.merge(repository, fastForward, { kind: "fast-forward" })
      ).toEqual(DONE)
    })

    it("refuses a fast-forward once the branches diverged, with git's words", async () => {
      const { merger, repository, diverged } = createFixture()

      expect(
        await merger.merge(repository, diverged, { kind: "fast-forward" })
      ).toMatchObject({
        ok: false,
        error: {
          kind: "not-fast-forward",
          details: expect.any(String) as unknown,
        },
      })
    })

    it("says HEAD holds the source already", async () => {
      const { merger, repository, merged } = createFixture()

      expect(
        await merger.merge(repository, merged, { kind: "merge-commit" })
      ).toEqual({ ok: true, value: { kind: "up-to-date" } })
    })

    it("stops on conflicts, listing them", async () => {
      const { merger, repository, conflicting } = createFixture()

      const outcome = await merger.merge(repository, conflicting, {
        kind: "merge-commit",
      })

      expect(outcome).toMatchObject({
        ok: true,
        value: { kind: "conflicted" },
      })
      expect(
        outcome.ok && outcome.value.kind === "conflicted"
          ? outcome.value.conflicts.length
          : 0
      ).toBeGreaterThan(0)
    })

    it("says the hook refused the squash's message", async () => {
      const { merger, repository, diverged, refusedMessage } = createFixture()

      expect(
        await merger.merge(repository, diverged, {
          kind: "squash",
          message: refusedMessage,
        })
      ).toMatchObject({ ok: false, error: { kind: "hook-failed" } })
    })

    it("waits for the operation in progress", async () => {
      const { merger, busy } = createFixture()

      expect(
        await merger.merge(busy.repository, busy.source, {
          kind: "merge-commit",
        })
      ).toMatchObject({ ok: false, error: { kind: "operation-in-progress" } })
    })

    it("refuses to overwrite local changes, with git's file list", async () => {
      const { merger, dirty } = createFixture()

      expect(
        await merger.merge(dirty.repository, dirty.source, {
          kind: "merge-commit",
        })
      ).toMatchObject({
        ok: false,
        error: {
          kind: "would-overwrite",
          details: expect.stringContaining("would be overwritten") as unknown,
        },
      })
    })
  })
}
