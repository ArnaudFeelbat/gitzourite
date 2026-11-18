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

/** A repository's branches, in refname order. */
export interface BranchList {
  readonly local: readonly LocalBranch[]
  readonly remote: readonly RemoteBranch[]
}

/** The branch HEAD points at, or null on a detached or unborn HEAD. */
export function headBranch(list: BranchList): LocalBranch | null {
  return list.local.find(({ isHead }) => isHead) ?? null
}

/** Where a branch with no upstream is pushed to (CLAUDE.md, Branches). */
export const DEFAULT_REMOTE = "origin"
