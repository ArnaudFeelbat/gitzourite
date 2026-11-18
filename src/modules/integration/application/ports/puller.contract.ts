import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { PullIntoRequest } from "../../domain/pull"
import type { Puller } from "./puller"

export interface PullerFixture {
  readonly puller: Puller
  /** HEAD's branch is behind its upstream. */
  readonly behind: RepositoryPath
  /** HEAD's branch and its upstream both have commits of their own. */
  readonly diverged: RepositoryPath
  /** HEAD's branch holds its upstream. */
  readonly upToDate: RepositoryPath
  /** HEAD's branch tracks nothing. */
  readonly noUpstream: RepositoryPath
  /** HEAD's branch is behind its upstream, with an operation in progress. */
  readonly busy: RepositoryPath
  /** HEAD's branch is behind its upstream, with local changes in the way. */
  readonly dirty: RepositoryPath
  /** A branch not checked out that its remote branch fast-forwards. */
  readonly elsewhere: {
    readonly repository: RepositoryPath
    readonly request: PullIntoRequest
  }
  /** A pull into a branch, in a repository whose remote cannot be reached. */
  readonly offline: {
    readonly repository: RepositoryPath
    readonly request: PullIntoRequest
  }
}

const DONE = {
  ok: true,
  value: { kind: "done", head: expect.any(String) as unknown },
}

/** What every Puller must do, whatever runs git behind it. */
export function describePullerContract(
  createFixture: () => PullerFixture
): void {
  describe("Puller contract", () => {
    it("fast-forwards the branch checked out", async () => {
      const { puller, behind } = createFixture()

      expect(await puller.pullCurrent(behind, "fast-forward")).toEqual(DONE)
    })

    it("merges diverged branches", async () => {
      const { puller, diverged } = createFixture()

      expect(await puller.pullCurrent(diverged, "merge")).toEqual(DONE)
    })

    it("rebases the branch's own commits on its upstream", async () => {
      const { puller, diverged } = createFixture()

      expect(await puller.pullCurrent(diverged, "rebase")).toEqual(DONE)
    })

    it("refuses a fast-forward once the branches diverged, with git's words", async () => {
      const { puller, diverged } = createFixture()

      expect(await puller.pullCurrent(diverged, "fast-forward")).toMatchObject({
        ok: false,
        error: {
          kind: "not-fast-forward",
          details: expect.any(String) as unknown,
        },
      })
    })

    it("says the branch holds its upstream already", async () => {
      const { puller, upToDate } = createFixture()

      expect(await puller.pullCurrent(upToDate, "merge")).toEqual({
        ok: true,
        value: { kind: "up-to-date" },
      })
    })

    it("says there is no upstream to pull", async () => {
      const { puller, noUpstream } = createFixture()

      expect(await puller.pullCurrent(noUpstream, "merge")).toMatchObject({
        ok: false,
        error: { kind: "no-upstream" },
      })
    })

    it("waits for the operation in progress", async () => {
      const { puller, busy } = createFixture()

      expect(await puller.pullCurrent(busy, "merge")).toMatchObject({
        ok: false,
        error: { kind: "operation-in-progress" },
      })
    })

    it("refuses to overwrite local changes, with git's file list", async () => {
      const { puller, dirty } = createFixture()

      expect(await puller.pullCurrent(dirty, "merge")).toMatchObject({
        ok: false,
        error: {
          kind: "would-overwrite",
          details: expect.stringContaining("would be overwritten") as unknown,
        },
      })
    })

    it("fast-forwards a branch not checked out", async () => {
      const { puller, elsewhere } = createFixture()

      expect(
        await puller.pullInto(elsewhere.repository, elsewhere.request)
      ).toEqual(DONE)
    })

    it("says the remote cannot be reached, with git's words", async () => {
      const { puller, offline } = createFixture()

      expect(
        await puller.pullInto(offline.repository, offline.request)
      ).toMatchObject({
        ok: false,
        error: { kind: "network", details: expect.any(String) as unknown },
      })
    })
  })
}
