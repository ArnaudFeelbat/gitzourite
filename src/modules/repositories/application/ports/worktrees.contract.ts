import { describe, expect, it } from "vitest"

import type { BranchName } from "@/shared/domain"

import {
  parseRepositoryPath,
  type FolderPath,
  type RepositoryPath,
} from "../../domain/path"
import type { Worktrees } from "./worktrees"

export interface WorktreesFixture {
  readonly worktrees: Worktrees
  /** A repository with no linked work tree yet. */
  readonly repository: RepositoryPath
  /** The branch checked out in its main work tree. */
  readonly checkedOut: BranchName
  /** A local branch checked out nowhere. */
  readonly free: BranchName
  /** A branch name no branch has. */
  readonly unused: BranchName
  /** The full id of one of its commits. */
  readonly commit: string
  /** Destinations that do not exist yet, in a folder that does. */
  readonly freeDestinations: readonly [FolderPath, FolderPath]
  /** A destination that already holds files. */
  readonly occupiedDestination: FolderPath
  /**
   * Leaves an untracked file in the linked work tree at `worktree`, as an
   * editor would.
   */
  readonly makeDirty: (worktree: RepositoryPath) => void
}

/** The root of a work tree added at `destination`. */
function rootOf(destination: FolderPath): RepositoryPath {
  const root = parseRepositoryPath(destination)
  if (root === null) {
    throw new Error("A destination folder is always absolute")
  }
  return root
}

/** What every Worktrees must do, whatever runs git behind it. */
export function describeWorktreesContract(
  createFixture: () => WorktreesFixture
): void {
  describe("Worktrees contract", () => {
    it("lists the main work tree first, with its branch", async () => {
      const { worktrees, repository, checkedOut } = createFixture()

      expect(await worktrees.list(repository)).toEqual([
        { path: repository, branch: checkedOut },
      ])
    })

    it("adds a work tree on the commit, detached", async () => {
      const { worktrees, repository, commit, freeDestinations } =
        createFixture()
      const [destination] = freeDestinations

      const added = await worktrees.add({
        repository,
        destination,
        start: { kind: "detached", commit },
      })

      expect(added).toEqual({
        ok: true,
        value: {
          path: destination,
          name: destination.split("/").at(-1),
          head: { kind: "detached", sha: commit },
        },
      })
    })

    it("adds a work tree on a free branch, then lists it", async () => {
      const { worktrees, repository, checkedOut, free, freeDestinations } =
        createFixture()
      const [destination] = freeDestinations

      const added = await worktrees.add({
        repository,
        destination,
        start: { kind: "branch", branch: free },
      })

      expect(added).toMatchObject({
        ok: true,
        value: { path: destination, head: { kind: "branch", name: free } },
      })
      expect(await worktrees.list(repository)).toEqual([
        { path: repository, branch: checkedOut },
        { path: destination, branch: free },
      ])
    })

    it("adds a work tree on a new branch made at the commit", async () => {
      const { worktrees, repository, unused, commit, freeDestinations } =
        createFixture()
      const [destination] = freeDestinations

      const added = await worktrees.add({
        repository,
        destination,
        start: { kind: "new-branch", branch: unused, commit },
      })

      expect(added).toMatchObject({
        ok: true,
        value: { head: { kind: "branch", name: unused } },
      })
    })

    it("refuses a branch checked out in another work tree", async () => {
      const { worktrees, repository, checkedOut, free, freeDestinations } =
        createFixture()
      const [first, second] = freeDestinations

      const main = await worktrees.add({
        repository,
        destination: first,
        start: { kind: "branch", branch: checkedOut },
      })
      await worktrees.add({
        repository,
        destination: first,
        start: { kind: "branch", branch: free },
      })
      const linked = await worktrees.add({
        repository,
        destination: second,
        start: { kind: "branch", branch: free },
      })

      expect(main).toMatchObject({
        ok: false,
        error: { kind: "branch-checked-out" },
      })
      expect(linked).toMatchObject({
        ok: false,
        error: { kind: "branch-checked-out" },
      })
    })

    it("refuses a new branch whose name is taken", async () => {
      const { worktrees, repository, free, commit, freeDestinations } =
        createFixture()

      expect(
        await worktrees.add({
          repository,
          destination: freeDestinations[0],
          start: { kind: "new-branch", branch: free, commit },
        })
      ).toMatchObject({ ok: false, error: { kind: "branch-exists" } })
    })

    it("refuses a destination that already holds files", async () => {
      const { worktrees, repository, commit, occupiedDestination } =
        createFixture()

      expect(
        await worktrees.add({
          repository,
          destination: occupiedDestination,
          start: { kind: "detached", commit },
        })
      ).toMatchObject({ ok: false, error: { kind: "destination-exists" } })
      expect(await worktrees.list(repository)).toHaveLength(1)
    })

    it("removes a linked work tree, which is no longer listed", async () => {
      const { worktrees, repository, checkedOut, free, freeDestinations } =
        createFixture()
      const worktree = rootOf(freeDestinations[0])
      await worktrees.add({
        repository,
        destination: freeDestinations[0],
        start: { kind: "branch", branch: free },
      })

      expect(
        await worktrees.remove({ repository, worktree, force: false })
      ).toEqual({ ok: true, value: null })
      expect(await worktrees.list(repository)).toEqual([
        { path: repository, branch: checkedOut },
      ])
    })

    it("refuses a dirty linked work tree, and keeps it", async () => {
      const { worktrees, repository, commit, freeDestinations, makeDirty } =
        createFixture()
      const worktree = rootOf(freeDestinations[0])
      await worktrees.add({
        repository,
        destination: freeDestinations[0],
        start: { kind: "detached", commit },
      })
      makeDirty(worktree)

      expect(
        await worktrees.remove({ repository, worktree, force: false })
      ).toMatchObject({ ok: false, error: { kind: "dirty" } })
      expect(await worktrees.list(repository)).toContainEqual({
        path: worktree,
        branch: null,
      })
    })

    it("removes a dirty linked work tree when forced", async () => {
      const { worktrees, repository, commit, freeDestinations, makeDirty } =
        createFixture()
      const worktree = rootOf(freeDestinations[0])
      await worktrees.add({
        repository,
        destination: freeDestinations[0],
        start: { kind: "detached", commit },
      })
      makeDirty(worktree)

      expect(
        await worktrees.remove({ repository, worktree, force: true })
      ).toEqual({ ok: true, value: null })
      expect(await worktrees.list(repository)).toHaveLength(1)
    })

    it("rejects removing a folder that is no work tree of the repository, even forced", async () => {
      const { worktrees, repository, occupiedDestination } = createFixture()

      await expect(
        worktrees.remove({
          repository,
          worktree: rootOf(occupiedDestination),
          force: true,
        })
      ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
      expect(await worktrees.list(repository)).toHaveLength(1)
    })

    it("rejects removing the main work tree", async () => {
      const { worktrees, repository } = createFixture()

      await expect(
        worktrees.remove({ repository, worktree: repository, force: true })
      ).rejects.toMatchObject({ name: "GatewayError" })
      await expect(
        worktrees.remove({ repository, worktree: repository, force: false })
      ).rejects.toMatchObject({ name: "GatewayError" })
      expect(await worktrees.list(repository)).toHaveLength(1)
    })
  })
}
