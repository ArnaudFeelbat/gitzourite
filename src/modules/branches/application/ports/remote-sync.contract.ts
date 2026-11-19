import { describe, expect, it } from "vitest"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { BranchName } from "../../domain/branch-name"
import type { RemoteSync } from "./remote-sync"

export interface RemoteSyncFixture {
  readonly remotes: RemoteSync
  readonly repository: RepositoryPath
  /** A repository whose remote cannot be reached. */
  readonly offline: RepositoryPath
  /** A branch ahead of its upstream, which the remote has not moved. */
  readonly fastForward: BranchName
  /** A branch with no upstream. */
  readonly unpublished: BranchName
  /** A branch whose remote branch has commits it lacks. */
  readonly behindRemote: BranchName
  /** Where that remote branch is now, and where it was last fetched. */
  readonly leases: { readonly current: CommitSha; readonly stale: CommitSha }
  /** A repository with no remote, and one of its branches. */
  readonly local: {
    readonly repository: RepositoryPath
    readonly branch: BranchName
  }
  readonly protectedBranch: BranchName
}

/** What every RemoteSync must do, whatever runs git behind it. */
export function describeRemoteSyncContract(
  createFixture: () => RemoteSyncFixture
): void {
  describe("RemoteSync contract", () => {
    it("fetches", async () => {
      const { remotes, repository } = createFixture()

      expect(await remotes.fetch(repository)).toEqual({ ok: true, value: null })
    })

    it("says when the remote cannot be reached, with git's words", async () => {
      const { remotes, offline } = createFixture()

      expect(await remotes.fetch(offline)).toMatchObject({
        ok: false,
        error: { kind: "network", details: expect.any(String) as unknown },
      })
    })

    it("pushes a branch to its upstream", async () => {
      const { remotes, repository, fastForward } = createFixture()

      expect(await remotes.push(repository, fastForward)).toEqual({
        ok: true,
        value: { remote: "origin", branch: fastForward, upstreamSet: false },
      })
    })

    it("pushes a branch with no upstream to origin, as its upstream", async () => {
      const { remotes, repository, unpublished } = createFixture()

      expect(await remotes.push(repository, unpublished)).toEqual({
        ok: true,
        value: { remote: "origin", branch: unpublished, upstreamSet: true },
      })
    })

    it("says a push was rejected, with git's words", async () => {
      const { remotes, repository, behindRemote } = createFixture()

      expect(await remotes.push(repository, behindRemote)).toMatchObject({
        ok: false,
        error: {
          kind: "rejected",
          details: expect.stringContaining("rejected") as unknown,
        },
      })
    })

    it("says there is no remote to push to", async () => {
      const { remotes, local } = createFixture()

      expect(await remotes.push(local.repository, local.branch)).toEqual({
        ok: false,
        error: { kind: "no-remote" },
      })
    })

    it("force-pushes while the remote branch is where it was seen", async () => {
      const { remotes, repository, behindRemote, leases } = createFixture()

      expect(
        await remotes.forcePush(repository, {
          name: behindRemote,
          expected: leases.current,
        })
      ).toMatchObject({ ok: true, value: { branch: behindRemote } })
    })

    it("refuses a force push on a stale lease", async () => {
      const { remotes, repository, behindRemote, leases } = createFixture()

      expect(
        await remotes.forcePush(repository, {
          name: behindRemote,
          expected: leases.stale,
        })
      ).toMatchObject({ ok: false, error: { kind: "rejected" } })
    })

    it("deletes a remote branch", async () => {
      const { remotes, repository, fastForward } = createFixture()
      const branch = { remote: "origin", name: fastForward }

      expect(await remotes.deleteRemote(repository, branch)).toEqual({
        ok: true,
        value: branch,
      })
    })

    it("never deletes main or master on a remote", async () => {
      const { remotes, repository, protectedBranch } = createFixture()

      expect(
        await remotes.deleteRemote(repository, {
          remote: "origin",
          name: protectedBranch,
        })
      ).toEqual({ ok: false, error: { kind: "protected-branch" } })
    })

    it("says when the remote to delete on cannot be reached", async () => {
      const { remotes, offline, fastForward } = createFixture()

      expect(
        await remotes.deleteRemote(offline, {
          remote: "origin",
          name: fastForward,
        })
      ).toMatchObject({ ok: false, error: { kind: "network" } })
    })

    it("says there is no such remote to delete on", async () => {
      const { remotes, local } = createFixture()

      expect(
        await remotes.deleteRemote(local.repository, {
          remote: "origin",
          name: local.branch,
        })
      ).toEqual({ ok: false, error: { kind: "no-remote" } })
    })

    it("never force-pushes main or master", async () => {
      const { remotes, repository, protectedBranch, leases } = createFixture()

      expect(
        await remotes.forcePush(repository, {
          name: protectedBranch,
          expected: leases.current,
        })
      ).toEqual({ ok: false, error: { kind: "protected-branch" } })
    })
  })
}
