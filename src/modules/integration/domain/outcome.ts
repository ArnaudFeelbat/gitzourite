import type { CommitSha } from "@/modules/history"

import type { Conflict } from "./operation"

/** How a merge, a pull, a cherry-pick, a revert or a continue ended. */
export type IntegrationOutcome =
  /**
   * It moved a branch: `head` is HEAD after it, or, for a pull into a
   * branch not checked out, that branch's new tip.
   */
  | { readonly kind: "done"; readonly head: CommitSha }
  /** There was nothing to bring in. */
  | { readonly kind: "up-to-date" }
  /** It stopped on conflicts: in progress until continued or aborted. */
  | { readonly kind: "conflicted"; readonly conflicts: readonly Conflict[] }

/** Git's words, for the collapsible details. */
type Details = string | null

/** Local changes would be lost: git lists the files in `details`. */
type WouldOverwrite = {
  readonly kind: "would-overwrite"
  readonly details: Details
}
/** The branches diverged, and only a fast-forward was asked for. */
type NotFastForward = {
  readonly kind: "not-fast-forward"
  readonly details: Details
}
/** Nothing is left to commit: the branch holds the changes already. */
type NothingToCommit = {
  readonly kind: "nothing-to-commit"
  readonly details: Details
}
/** A commit hook refused the commit: its output is the details. */
type HookFailed = { readonly kind: "hook-failed"; readonly details: Details }
/** Another operation is stopped in progress: continue or abort it first. */
type OperationInProgress = {
  readonly kind: "operation-in-progress"
  readonly details: Details
}
/**
 * Files are still unmerged: before a continue, or before starting
 * anything while a stash that conflicted left some.
 */
type UnmergedFiles = {
  readonly kind: "unmerged-files"
  readonly details: Details
}
/** Nothing is stopped in progress. */
type NoOperation = { readonly kind: "no-operation"; readonly details: Details }

export type MergeFailure =
  | WouldOverwrite
  | NotFastForward
  | NothingToCommit
  | HookFailed
  | OperationInProgress
  | UnmergedFiles

export type PullFailure =
  /** HEAD is detached, unborn, or its branch tracks nothing. */
  | { readonly kind: "no-upstream"; readonly details: Details }
  | NotFastForward
  | WouldOverwrite
  | OperationInProgress
  | UnmergedFiles
  | { readonly kind: "auth-failed"; readonly details: Details }
  | { readonly kind: "network"; readonly details: Details }

export type CherryPickFailure =
  | WouldOverwrite
  /** The branch holds the changes of every commit already. */
  | NothingToCommit
  | OperationInProgress
  | UnmergedFiles

export type RevertFailure =
  | WouldOverwrite
  /** HEAD holds none of the commit's changes any more: nothing to undo. */
  | NothingToCommit
  | HookFailed
  | OperationInProgress
  | UnmergedFiles

export type ContinueFailure =
  NoOperation | UnmergedFiles | NothingToCommit | HookFailed

export type AbortFailure = NoOperation

export type ResolveFailure =
  | NoOperation
  /** The file is not unmerged (any more). */
  | { readonly kind: "not-found"; readonly details: Details }
