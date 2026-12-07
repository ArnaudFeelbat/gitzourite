import { describe, expect, it } from "vitest"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { StashCatalog } from "./stash-catalog"

export interface StashCatalogFixture {
  readonly catalog: StashCatalog
  /** A repository with two stashes or more. */
  readonly repository: RepositoryPath
  /** One of its stashes, and what it holds. */
  readonly stash: {
    readonly sha: CommitSha
    readonly base: CommitSha
    readonly message: string
    /** A tracked file it changed. */
    readonly modified: string
    /** An untracked file it took. */
    readonly untracked: string
  }
  /** A repository with no stash. */
  readonly empty: RepositoryPath
  /** An id no stash of `repository` has. */
  readonly gone: CommitSha
}

/** What every StashCatalog must do, whatever reads git behind it. */
export function describeStashCatalogContract(
  createFixture: () => StashCatalogFixture
): void {
  describe("StashCatalog contract", () => {
    it("lists the stashes newest first, each at its place", async () => {
      const { catalog, repository } = createFixture()

      const stashes = await catalog.list(repository)

      expect(stashes.length).toBeGreaterThanOrEqual(2)
      expect(stashes.map(({ index }) => index)).toEqual(
        stashes.map((_, place) => place)
      )
      const times = stashes.map(({ date }) => date.getTime())
      expect(times).toEqual(times.toSorted((one, other) => other - one))
    })

    it("lists a stash with its base and git's message", async () => {
      const { catalog, repository, stash } = createFixture()

      const stashes = await catalog.list(repository)

      expect(stashes.find(({ sha }) => sha === stash.sha)).toMatchObject({
        base: stash.base,
        message: stash.message,
      })
    })

    it("lists nothing in a repository with no stash", async () => {
      const { catalog, empty } = createFixture()

      expect(await catalog.list(empty)).toEqual([])
    })

    it("reads a stash's files by path, an untracked one as added", async () => {
      const { catalog, repository, stash } = createFixture()

      const files = await catalog.files(repository, stash.sha)

      const paths = files.map(({ path }) => path)
      expect(paths).toEqual(paths.toSorted())
      expect(files).toContainEqual(
        expect.objectContaining({ path: stash.modified, status: "modified" })
      )
      expect(files).toContainEqual(
        expect.objectContaining({ path: stash.untracked, status: "added" })
      )
    })

    it("diffs an untracked file of a stash as all added", async () => {
      const { catalog, repository, stash } = createFixture()

      const diff = await catalog.fileDiff(repository, {
        sha: stash.sha,
        path: stash.untracked,
        oldPath: null,
      })

      expect(diff.kind).toBe("text")
      const lines =
        diff.kind === "text" ? diff.hunks.flatMap((h) => h.lines) : []
      expect(lines.length).toBeGreaterThan(0)
      expect(lines.every(({ kind }) => kind === "addition")).toBe(true)
    })

    it("says a stash no longer there is not found", async () => {
      const { catalog, repository, gone } = createFixture()

      await expect(catalog.files(repository, gone)).rejects.toMatchObject({
        name: "GatewayError",
        kind: "not-found",
      })
    })
  })
}
