import type { CommitSha } from "@/modules/history"

import type { BranchName } from "./branch-name"

/** How a local branch stands against the remote branch it tracks. */
export type UpstreamState =
  | {
      readonly kind: "tracking"
      /** Commits the local branch has that the remote branch lacks. */
      readonly ahead: number
      readonly behind: number
    }
  /** The remote branch was deleted, and a fetch pruned it. */
  | { readonly kind: "gone" }

export interface Upstream {
  /** `origin`, or `.` for a local branch tracked as an upstream. */
  readonly remote: string
  readonly name: BranchName
  readonly state: UpstreamState
}

export interface LocalBranch {
  readonly name: BranchName
  readonly tip: CommitSha
  /** HEAD points at it: the branch checked out. */
  readonly isHead: boolean
  readonly upstream: Upstream | null
}

/** A remote-tracking branch: the remote's branch as the last fetch saw it. */
export interface RemoteBranch {
  readonly remote: string
  /** Without the remote: `feat/x` for `origin/feat/x`. */
  readonly name: BranchName
  readonly tip: CommitSha
}

/** A remote branch by its remote and its name there: `origin`, `feat/x`. */
export interface RemoteBranchRef {
  readonly remote: string
  readonly name: BranchName
}

/** A repository's branches, in refname order. */
export interface BranchList {
  readonly local: readonly LocalBranch[]
  readonly remote: readonly RemoteBranch[]
}

/** A remote branch's short name, as git prints it: `origin/feat/x`. */
export function remoteBranchLabel({ remote, name }: RemoteBranchRef): string {
  return `${remote}/${name}`
}

/**
 * The remote branch a local branch tracks, which deleting both would
 * delete too; null when it tracks none, a local branch (`.`), or one a
 * fetch found gone: there is nothing left there to delete.
 */
export function remoteCounterpart(branch: LocalBranch): RemoteBranchRef | null {
  const { upstream } = branch
  if (
    upstream === null ||
    upstream.state.kind === "gone" ||
    upstream.remote === LOCAL_REMOTE
  ) {
    return null
  }
  return { remote: upstream.remote, name: upstream.name }
}

/** What git calls the repository itself when it stands for a remote. */
export const LOCAL_REMOTE = "."

/** The branch HEAD points at, or null on a detached or unborn HEAD. */
export function headBranch(list: BranchList): LocalBranch | null {
  return list.local.find(({ isHead }) => isHead) ?? null
}

/** The remote branches of each remote, the remotes in refname order. */
export function remoteBranchesByRemote(
  remote: readonly RemoteBranch[]
): readonly {
  readonly remote: string
  readonly branches: readonly RemoteBranch[]
}[] {
  const groups = new Map<string, RemoteBranch[]>()
  for (const branch of remote) {
    groups.set(branch.remote, [...(groups.get(branch.remote) ?? []), branch])
  }
  return [...groups].map(([name, branches]) => ({ remote: name, branches }))
}

/**
 * The tip a force push may replace: where the remote branch was when the
 * person last saw it. Null when the list holds no such remote branch, as
 * when it was never fetched: nothing seen, nothing to lease on.
 */
export function forcePushLease(
  list: BranchList,
  branch: LocalBranch
): CommitSha | null {
  const { remote, name } = pushDestination(branch)
  return (
    list.remote.find(
      (candidate) => candidate.remote === remote && candidate.name === name
    )?.tip ?? null
  )
}

/** Where a push sends a branch: its upstream, else the same name on origin. */
export function pushDestination(branch: LocalBranch): RemoteBranchRef {
  return branch.upstream === null
    ? { remote: DEFAULT_REMOTE, name: branch.name }
    : { remote: branch.upstream.remote, name: branch.upstream.name }
}

/** Where a branch with no upstream is pushed to (CLAUDE.md, Branches). */
export const DEFAULT_REMOTE = "origin"
