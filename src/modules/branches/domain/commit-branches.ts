import { LOCAL_REMOTE, type RemoteBranchRef } from "./branch"
import type { BranchName } from "./branch-name"

/** A local branch pointing at a commit. */
export interface LocalBranchOnCommit {
  readonly name: BranchName
  /** It is the branch checked out. */
  readonly isHead: boolean
  /**
   * The remote branch it tracks; null when none, a local branch (`.`), or
   * one gone.
   */
  readonly tracked: RemoteBranchRef | null
}

/**
 * A branch label of a commit, as its menu offers it: a local branch, or a
 * remote branch that no local branch on the same commit tracks.
 */
export type CommitBranchLabel =
  | { readonly kind: "local"; readonly branch: LocalBranchOnCommit }
  | { readonly kind: "remote"; readonly branch: RemoteBranchRef }

/** The remote branch an upstream names; null for a local branch (`.`). */
export function trackedRemoteBranch(
  upstream: RemoteBranchRef | null
): RemoteBranchRef | null {
  return upstream === null || upstream.remote === LOCAL_REMOTE ? null : upstream
}

function sameRemoteBranch(a: RemoteBranchRef, b: RemoteBranchRef): boolean {
  return a.remote === b.remote && a.name === b.name
}

/**
 * The labels a commit's menu offers entries for: every local branch, then
 * every remote branch not tracked by one of them. A remote branch a local
 * one tracks is reached from the local one's entries (delete it, delete
 * both), so listing it again would only repeat them.
 */
export function commitBranchLabels(
  locals: readonly LocalBranchOnCommit[],
  remotes: readonly RemoteBranchRef[]
): readonly CommitBranchLabel[] {
  const untracked = remotes.filter(
    (remote) =>
      !locals.some(
        ({ tracked }) => tracked !== null && sameRemoteBranch(tracked, remote)
      )
  )
  return [
    ...locals.map((branch) => ({ kind: "local" as const, branch })),
    ...untracked.map((branch) => ({ kind: "remote" as const, branch })),
  ]
}
