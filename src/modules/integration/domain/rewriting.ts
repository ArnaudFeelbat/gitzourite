import type { BranchName } from "@/modules/branches"
import type { CommitSha } from "@/modules/history"
import type { CommitMessage } from "@/modules/working-copy"

/**
 * A commit of the branch checked out that may be rewritten (its message
 * edited, the commit dropped or moved), as git keeps it.
 */
export interface RewriteTarget {
  /** The whole message, without its trailing newlines. */
  readonly message: string
  /**
   * A remote branch holds it: publishing the rewrite needs a force push,
   * and whoever has the commit already keeps the old one.
   */
  readonly pushed: boolean
}

/** A commit of the branch checked out to give a new message. */
export interface RewordRequest {
  /** The branch the person saw checked out: only it is rewritten. */
  readonly branch: BranchName
  readonly commit: CommitSha
  readonly message: CommitMessage
}

/** The branch's tip once its history is rewritten. */
export interface Rewritten {
  readonly head: CommitSha
}

/** Git's words, for the collapsible details. */
type Details = string | null

/** Why a commit's history cannot be rewritten now. */
export type RewriteRefusal =
  /** HEAD is detached: there is no branch to rewrite. */
  | { readonly kind: "detached-head"; readonly details: Details }
  /** The commit is not on the first-parent line of the branch checked out. */
  | { readonly kind: "not-on-branch"; readonly details: Details }
  /** It is a merge, or a merge lies between it and HEAD. */
  | { readonly kind: "merge-in-range"; readonly details: Details }
  | { readonly kind: "operation-in-progress"; readonly details: Details }
  | { readonly kind: "unmerged-files"; readonly details: Details }

/**
 * HEAD left the branch the person saw, or the branch moved while it was
 * rewritten: nothing changed.
 */
type HeadMoved = { readonly kind: "head-moved"; readonly details: Details }
/** `user.name` or `user.email` is not set. */
type IdentityUnknown = {
  readonly kind: "identity-unknown"
  readonly details: Details
}

export type RewordFailure = RewriteRefusal | HeadMoved | IdentityUnknown

/** A commit of the branch checked out to drop, or to move one older. */
export interface RewriteRequest {
  /** The branch the person saw checked out: only it is rewritten. */
  readonly branch: BranchName
  readonly commit: CommitSha
}

/** Why a drop or a move did not start; nothing changed. */
export type RebaseFailure =
  | RewriteRefusal
  | HeadMoved
  | IdentityUnknown
  /** Tracked files have changes, staged or not: commit them first. */
  | { readonly kind: "dirty-working-tree"; readonly details: Details }
  /**
   * The commit is the root, or, for a move, sits on it: nothing would be
   * left below.
   */
  | { readonly kind: "root-commit"; readonly details: Details }
  /** An untracked file is in the rebase's way: git lists it. */
  | { readonly kind: "would-overwrite"; readonly details: Details }

/** What a commit's menu rewrites. */
export type RewriteAction = "reword" | "drop" | "move-down"

/** What the menu knows of a commit before asking git. */
interface RewriteCandidate {
  readonly head: "branch" | "detached" | "unborn"
  readonly operationInProgress: boolean
  /** How many parents the commit has. */
  readonly parents: number
}

/** Why a commit's menu cannot offer a rewrite. */
export type RewriteBlocker =
  | "unborn"
  | "detached-head"
  | "operation-in-progress"
  | "merge-commit"
  | "root-commit"

/**
 * Why `action` cannot be offered on the commit, as far as the menu can
 * tell; null when git is to be asked. A root commit can be reworded, never
 * dropped or moved: nothing would be left below it.
 */
export function rewriteBlocker(
  action: RewriteAction,
  { head, operationInProgress, parents }: RewriteCandidate
): RewriteBlocker | null {
  if (head === "unborn") {
    return "unborn"
  }
  if (head === "detached") {
    return "detached-head"
  }
  if (operationInProgress) {
    return "operation-in-progress"
  }
  if (parents > 1) {
    return "merge-commit"
  }
  return parents === 0 && action !== "reword" ? "root-commit" : null
}

/** Why the edited message cannot be saved yet. */
export type RewordBlocker = "summary-missing" | "unchanged"

/**
 * Why `edited` cannot replace `original`: it has no summary (null), or it
 * says the same thing; null when it can.
 */
export function rewordBlocker(
  edited: CommitMessage | null,
  original: CommitMessage
): RewordBlocker | null {
  if (edited === null) {
    return "summary-missing"
  }
  return edited.summary === original.summary &&
    edited.description === original.description
    ? "unchanged"
    : null
}
