import type { BranchName } from "@/modules/branches"
import type { CommitSha } from "@/modules/history"
import type { CommitMessage } from "@/modules/working-copy"

/** A commit whose message may be edited, as git keeps it. */
export interface RewordTarget {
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

export type RewordFailure =
  | RewriteRefusal
  /**
   * HEAD left the branch the person saw, or the branch moved while it was
   * rewritten: nothing changed.
   */
  | { readonly kind: "head-moved"; readonly details: Details }
  /** `user.name` or `user.email` is not set. */
  | { readonly kind: "identity-unknown"; readonly details: Details }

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
