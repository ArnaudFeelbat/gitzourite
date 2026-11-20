import { describe, expect, it } from "vitest"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { BranchName } from "../../domain/branch-name"
import type { BranchOperations } from "./branch-operations"

interface RemoteRef {
  readonly remote: string
  readonly name: BranchName
}

export interface BranchOperationsFixture {
  readonly operations: BranchOperations
  readonly repository: RepositoryPath
  /** A local branch other than HEAD's. */
  readonly local: BranchName
  /** A remote branch no local branch tracks, nor shares its name. */
  readonly untracked: RemoteRef
  /** A remote branch a local branch tracks, and that local branch. */
  readonly tracked: RemoteRef & { readonly local: BranchName }
  /**
   * A remote branch a local branch tracks while behind it with no commit
   * of its own: that branch, its tip, the remote branch's, and how many
   * commits apart they are.
   */
  readonly behind: RemoteRef & {
    readonly local: BranchName
    readonly from: CommitSha
    readonly to: CommitSha
    readonly commits: number
  }
  /** A remote branch a local branch tracks while each has commits of its own. */
  readonly diverged: RemoteRef & {
    readonly local: BranchName
    readonly ahead: number
    readonly behind: number
  }
  /**
   * A remote branch a local branch tracks while behind it, whose commits
   * would overwrite local changes: switching keeps them, fast-forwarding
   * would not.
   */
  readonly overwritingUpdate: RemoteRef & { readonly local: BranchName }
  /** A remote branch whose name a local branch tracking nothing has. */
  readonly shadowed: RemoteRef
  /** A local branch switching to which would overwrite local changes. */
  readonly overwriting: BranchName
  /** A name no branch has, switching to which overwrites nothing. */
  readonly newName: BranchName
  /** A name no branch has, switching to which would overwrite changes. */
  readonly overwritingNewName: BranchName
  /** A commit of `repository`. */
  readonly commit: CommitSha
  /** A commit of `repository` checking out which would overwrite changes. */
  readonly overwritingCommit: CommitSha
  /** A branch merged into its upstream or HEAD. */
  readonly merged: BranchName
  /** A branch with commits nowhere else. */
  readonly unmerged: BranchName
  /** The branch checked out. */
  readonly current: BranchName
  /** A branch checked out in another work tree, and that work tree's root. */
  readonly elsewhere: {
    readonly branch: BranchName
    readonly worktree: RepositoryPath
  }
  /**
   * A repository whose branch checked out is `current`, with a merge
   * stopped on conflicts.
   */
  readonly stopped: RepositoryPath
}

const UNCHANGED = { kind: "unchanged" } as const

/** What every BranchOperations must do, whatever runs git behind it. */
export function describeBranchOperationsContract(
  createFixture: () => BranchOperationsFixture
): void {
  describe("BranchOperations contract", () => {
    it("checks out a local branch", async () => {
      const { operations, repository, local } = createFixture()

      expect(
        await operations.checkout(repository, { kind: "local", name: local })
      ).toEqual({
        ok: true,
        value: { branch: local, created: false, update: UNCHANGED },
      })
    })

    it("checks out a remote branch through a new branch tracking it", async () => {
      const { operations, repository, untracked } = createFixture()

      expect(
        await operations.checkout(repository, {
          kind: "remote",
          ...untracked,
        })
      ).toEqual({
        ok: true,
        value: { branch: untracked.name, created: true, update: UNCHANGED },
      })
    })

    it("checks out a remote branch through the branch already tracking it", async () => {
      const { operations, repository, tracked } = createFixture()

      expect(
        await operations.checkout(repository, {
          kind: "remote",
          remote: tracked.remote,
          name: tracked.name,
        })
      ).toEqual({
        ok: true,
        value: { branch: tracked.local, created: false, update: UNCHANGED },
      })
    })

    it("fast-forwards the branch tracking a remote branch it is behind", async () => {
      const { operations, repository, behind } = createFixture()
      const { local, from, to, commits, ...target } = behind

      expect(
        await operations.checkout(repository, { kind: "remote", ...target })
      ).toEqual({
        ok: true,
        value: {
          branch: local,
          created: false,
          update: { kind: "fast-forwarded", from, to, commits },
        },
      })
    })

    it("checks out a diverged tracking branch, saying how far apart", async () => {
      const { operations, repository, diverged } = createFixture()
      const { local, ahead, behind, ...target } = diverged

      expect(
        await operations.checkout(repository, { kind: "remote", ...target })
      ).toEqual({
        ok: true,
        value: {
          branch: local,
          created: false,
          update: { kind: "diverged", ahead, behind },
        },
      })
    })

    it("keeps the checkout when the fast-forward would overwrite local changes", async () => {
      const { operations, repository, overwritingUpdate } = createFixture()
      const { local, ...target } = overwritingUpdate

      expect(
        await operations.checkout(repository, { kind: "remote", ...target })
      ).toMatchObject({
        ok: true,
        value: {
          branch: local,
          created: false,
          update: {
            kind: "fast-forward-refused",
            details: expect.stringContaining("would be overwritten") as unknown,
          },
        },
      })
    })

    it("refuses a remote branch whose name a branch tracking elsewhere has", async () => {
      const { operations, repository, shadowed } = createFixture()

      expect(
        await operations.checkout(repository, { kind: "remote", ...shadowed })
      ).toMatchObject({ ok: false, error: { kind: "branch-exists" } })
    })

    it("refuses to overwrite local changes, with git's file list", async () => {
      const { operations, repository, overwriting } = createFixture()

      expect(
        await operations.checkout(repository, {
          kind: "local",
          name: overwriting,
        })
      ).toMatchObject({
        ok: false,
        error: {
          kind: "would-overwrite",
          details: expect.stringContaining("would be overwritten") as unknown,
        },
      })
    })

    it("checks out a commit as a detached HEAD", async () => {
      const { operations, repository, commit } = createFixture()

      expect(await operations.checkoutCommit(repository, commit)).toEqual({
        ok: true,
        value: commit,
      })
    })

    it("refuses to detach HEAD where local changes would be overwritten", async () => {
      const { operations, repository, overwritingCommit } = createFixture()

      expect(
        await operations.checkoutCommit(repository, overwritingCommit)
      ).toMatchObject({
        ok: false,
        error: {
          kind: "would-overwrite",
          details: expect.stringContaining("would be overwritten") as unknown,
        },
      })
    })

    it("checks out no branch while an operation is stopped, naming it", async () => {
      const { operations, stopped, local, untracked } = createFixture()
      const refused = {
        ok: false,
        error: { kind: "operation-in-progress", operation: "merge" },
      }

      expect(
        await operations.checkout(stopped, { kind: "local", name: local })
      ).toMatchObject(refused)
      expect(
        await operations.checkout(stopped, { kind: "remote", ...untracked })
      ).toMatchObject(refused)
    })

    it("detaches HEAD nowhere while an operation is stopped, naming it", async () => {
      const { operations, stopped, commit } = createFixture()

      expect(await operations.checkoutCommit(stopped, commit)).toMatchObject({
        ok: false,
        error: { kind: "operation-in-progress", operation: "merge" },
      })
    })

    it("creates a branch at HEAD", async () => {
      const { operations, repository, newName } = createFixture()

      expect(
        await operations.create(repository, {
          name: newName,
          start: { kind: "head" },
          checkout: false,
        })
      ).toEqual({ ok: true, value: newName })
    })

    it("creates a branch from a commit and switches to it", async () => {
      const { operations, repository, newName, commit } = createFixture()

      expect(
        await operations.create(repository, {
          name: newName,
          start: { kind: "commit", sha: commit },
          checkout: true,
        })
      ).toEqual({ ok: true, value: newName })
    })

    it("refuses a name a branch has", async () => {
      const { operations, repository, local } = createFixture()

      expect(
        await operations.create(repository, {
          name: local,
          start: { kind: "head" },
          checkout: false,
        })
      ).toMatchObject({ ok: false, error: { kind: "branch-exists" } })
    })

    it("makes nothing when switching would overwrite local changes", async () => {
      const { operations, repository, overwritingNewName } = createFixture()

      expect(
        await operations.create(repository, {
          name: overwritingNewName,
          start: { kind: "head" },
          checkout: true,
        })
      ).toMatchObject({ ok: false, error: { kind: "would-overwrite" } })
    })

    it("deletes a merged branch", async () => {
      const { operations, repository, merged } = createFixture()

      expect(
        await operations.delete(repository, { name: merged, force: false })
      ).toEqual({ ok: true, value: merged })
    })

    it("asks before deleting an unmerged branch, and deletes it when forced", async () => {
      const { operations, repository, unmerged } = createFixture()

      expect(
        await operations.delete(repository, { name: unmerged, force: false })
      ).toMatchObject({ ok: false, error: { kind: "not-fully-merged" } })
      expect(
        await operations.delete(repository, { name: unmerged, force: true })
      ).toEqual({ ok: true, value: unmerged })
    })

    it.each(["soft", "mixed", "hard"] as const)(
      "resets the branch checked out to a commit, %s",
      async (mode) => {
        const { operations, repository, current, commit } = createFixture()

        expect(
          await operations.reset(repository, {
            branch: current,
            target: commit,
            mode,
          })
        ).toEqual({ ok: true, value: commit })
      }
    )

    it("resets nothing when HEAD is no longer on the branch", async () => {
      const { operations, repository, local, commit } = createFixture()

      expect(
        await operations.reset(repository, {
          branch: local,
          target: commit,
          mode: "hard",
        })
      ).toMatchObject({ ok: false, error: { kind: "head-moved" } })
    })

    it("resets nothing while an operation is stopped in progress", async () => {
      const { operations, stopped, current, commit } = createFixture()

      expect(
        await operations.reset(stopped, {
          branch: current,
          target: commit,
          mode: "soft",
        })
      ).toMatchObject({ ok: false, error: { kind: "operation-in-progress" } })
    })

    it("renames a branch, answering its new name", async () => {
      const { operations, repository, local, newName } = createFixture()

      expect(
        await operations.rename(repository, { name: local, newName })
      ).toEqual({ ok: true, value: newName })
    })

    it("renames the branch checked out", async () => {
      const { operations, repository, current, newName } = createFixture()

      expect(
        await operations.rename(repository, { name: current, newName })
      ).toEqual({ ok: true, value: newName })
    })

    it("refuses a new name a branch has", async () => {
      const { operations, repository, local, current } = createFixture()

      expect(
        await operations.rename(repository, { name: local, newName: current })
      ).toMatchObject({ ok: false, error: { kind: "branch-exists" } })
    })

    it("sets a branch's upstream, then unsets it", async () => {
      const { operations, repository, local, untracked } = createFixture()

      await expect(
        operations.setUpstream(repository, {
          branch: local,
          upstream: untracked,
        })
      ).resolves.toBeUndefined()
      await expect(
        operations.setUpstream(repository, { branch: local, upstream: null })
      ).resolves.toBeUndefined()
    })

    it("refuses an upstream that does not exist", async () => {
      const { operations, repository, local, untracked, newName } =
        createFixture()

      await expect(
        operations.setUpstream(repository, {
          branch: local,
          upstream: { remote: untracked.remote, name: newName },
        })
      ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
    })

    it("never deletes the branch checked out", async () => {
      const { operations, repository, current } = createFixture()

      expect(
        await operations.delete(repository, { name: current, force: true })
      ).toEqual({ ok: false, error: { kind: "current-branch" } })
    })

    it("never deletes a branch checked out in another work tree, and names it", async () => {
      const { operations, repository, elsewhere } = createFixture()

      expect(
        await operations.delete(repository, {
          name: elsewhere.branch,
          force: true,
        })
      ).toMatchObject({
        ok: false,
        error: { kind: "checked-out-elsewhere", worktree: elsewhere.worktree },
      })
    })
  })
}
