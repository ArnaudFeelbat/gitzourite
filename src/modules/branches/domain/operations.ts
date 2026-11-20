import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { RemoteBranchRef } from "./branch"
import type { BranchName } from "./branch-name"

/** What a checkout switches to. */
export type CheckoutTarget =
  | { readonly kind: "local"; readonly name: BranchName }
  /** Through the local branch tracking it, made when there is none. */
  | {
      readonly kind: "remote"
      readonly remote: string
      readonly name: BranchName
    }

/** Git's words, for the collapsible details. */
type Details = string | null

/**
 * How checking out a remote branch left the local branch tracking it,
 * measured against the remote-tracking ref as it was: nothing is fetched.
 */
export type BranchUpdate =
  /**
   * Not moved: a local branch was checked out, the branch was just made
   * from the remote one, or the remote one has nothing it lacks.
   */
  | { readonly kind: "unchanged" }
  /** It was behind with no commit of its own: it now is where the remote is. */
  | {
      readonly kind: "fast-forwarded"
      readonly from: CommitSha
      readonly to: CommitSha
      /** The commits it gained. */
      readonly commits: number
    }
  /** Each has commits the other lacks: only a pull can join them. */
  | {
      readonly kind: "diverged"
      readonly ahead: number
      readonly behind: number
    }
  /**
   * It was behind, but git refused the fast-forward once it was checked
   * out, typically for local changes it would overwrite.
   */
  | { readonly kind: "fast-forward-refused"; readonly details: Details }

export interface CheckedOut {
  /** The local branch now checked out. */
  readonly branch: BranchName
  /** Whether the checkout made it, to track a remote branch. */
  readonly created: boolean
  readonly update: BranchUpdate
}

/** An operation stopped in progress, as developers name it. */
export type StoppedOperation =
  "merge" | "squash-merge" | "cherry-pick" | "rebase" | "revert"

/** Why nothing can be checked out before what is in progress is ended. */
type CheckoutBlocked =
  /**
   * A merge, a cherry-pick, a rebase or a revert is stopped in progress:
   * it must be continued or aborted first. `operation` is null when git
   * did not say which (`git am`, or git's own refusal).
   */
  | {
      readonly kind: "operation-in-progress"
      readonly operation: StoppedOperation | null
      readonly details: Details
    }
  /** Files are left unmerged, with no operation to continue. */
  | { readonly kind: "unmerged-files"; readonly details: Details }

export type CheckoutFailure =
  /** Local changes would be lost: git lists the files in `details`. */
  | { readonly kind: "would-overwrite"; readonly details: Details }
  /** A local branch of that name exists and tracks something else. */
  | { readonly kind: "branch-exists"; readonly details: Details }
  | CheckoutBlocked

/** Why a commit could not be checked out as a detached HEAD. */
export type CommitCheckoutFailure =
  /** Local changes would be lost: git lists the files in `details`. */
  | { readonly kind: "would-overwrite"; readonly details: Details }
  | CheckoutBlocked

/** Where a new branch starts. */
export type BranchStart =
  | { readonly kind: "head" }
  | { readonly kind: "local"; readonly name: BranchName }
  | {
      readonly kind: "remote"
      readonly remote: string
      readonly name: BranchName
    }
  | { readonly kind: "commit"; readonly sha: CommitSha }

export interface CreateBranchRequest {
  readonly name: BranchName
  readonly start: BranchStart
  /** Switch to it once made. */
  readonly checkout: boolean
}

export type CreateBranchFailure =
  | { readonly kind: "invalid-name"; readonly details: Details }
  | { readonly kind: "branch-exists"; readonly details: Details }
  /** Switching would lose local changes; git made nothing then. */
  | { readonly kind: "would-overwrite"; readonly details: Details }
  /** The start point is gone, or HEAD has no commit yet. */
  | { readonly kind: "start-not-found"; readonly details: Details }

export interface DeleteBranchRequest {
  readonly name: BranchName
  /**
   * Even when not merged (`git branch -D`): only after the person
   * confirmed a second time that its commits may be lost.
   */
  readonly force: boolean
}

export type DeleteBranchFailure =
  | { readonly kind: "not-fully-merged"; readonly details: Details }
  | { readonly kind: "current-branch" }
  /**
   * Checked out in another work tree of the repository: `worktree` is its
   * root, null when git refused before the app could say which.
   */
  | {
      readonly kind: "checked-out-elsewhere"
      readonly worktree: RepositoryPath | null
      readonly details: Details
    }

/** A network operation that could not reach the remote, or log in. */
export type RemoteFailure =
  | { readonly kind: "auth-failed"; readonly details: Details }
  | { readonly kind: "network"; readonly details: Details }

export type FetchFailure = RemoteFailure

export interface Pushed {
  readonly remote: string
  /** The remote branch pushed to. */
  readonly branch: BranchName
  /** The push made it the local branch's upstream. */
  readonly upstreamSet: boolean
}

export type PushFailure =
  | RemoteFailure
  /** Non-fast-forward: the remote has commits the branch lacks. */
  | { readonly kind: "rejected"; readonly details: Details }
  /** No upstream, and no `origin` to push it to. */
  | { readonly kind: "no-remote" }

export interface ForcePushRequest {
  readonly name: BranchName
  /** The remote branch's tip the person saw: the lease. */
  readonly expected: CommitSha
}

export type ForcePushFailure =
  | RemoteFailure
  /** The remote branch moved since: the lease is stale. */
  | { readonly kind: "rejected"; readonly details: Details }
  | { readonly kind: "no-remote" }
  /** main and master are never force-pushed. */
  | { readonly kind: "protected-branch" }

/**
 * What a reset does besides moving the branch: `soft` keeps what the
 * commits left behind brought in staged, `mixed` keeps it unstaged, `hard`
 * discards it and every uncommitted change to tracked files.
 */
export type ResetMode = "soft" | "mixed" | "hard"

export interface ResetRequest {
  /** The branch checked out, as the person saw it. */
  readonly branch: BranchName
  /** The commit it is moved to. */
  readonly target: CommitSha
  readonly mode: ResetMode
}

export type ResetFailure =
  /** HEAD is no longer on that branch: nothing was reset. */
  | { readonly kind: "head-moved"; readonly details: Details }
  /** A merge, a cherry-pick, a rebase or a revert is stopped in progress. */
  | { readonly kind: "operation-in-progress"; readonly details: Details }
  /** Files are left unmerged, with no operation to continue. */
  | { readonly kind: "unmerged-files"; readonly details: Details }

export interface RenameBranchRequest {
  readonly name: BranchName
  readonly newName: BranchName
}

export type RenameBranchFailure =
  | { readonly kind: "invalid-name"; readonly details: Details }
  /** A local branch has the new name already. */
  | { readonly kind: "branch-exists"; readonly details: Details }

export interface SetUpstreamRequest {
  readonly branch: BranchName
  /** The remote branch it is to track; null to track none. */
  readonly upstream: RemoteBranchRef | null
}

export type DeleteRemoteBranchFailure =
  | RemoteFailure
  /** The remote refused: a protected or default branch, or a hook. */
  | { readonly kind: "rejected"; readonly details: Details }
  /** The repository has no remote of that name. */
  | { readonly kind: "no-remote" }
  /** main and master are never deleted on a remote. */
  | { readonly kind: "protected-branch" }
