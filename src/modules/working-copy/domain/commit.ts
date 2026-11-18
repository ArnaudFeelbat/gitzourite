import type { CommitSha } from "@/modules/history"

import type { CommitMessage } from "./commit-message"

export interface CommitRequest {
  readonly message: CommitMessage
  /**
   * Replace the last commit by one with the staged changes added and this
   * message; nothing staged is then fine.
   */
  readonly amend: boolean
}

/** The commit just made. */
export interface Committed {
  readonly sha: CommitSha
}

/** Git's words, for the collapsible details. */
type Details = string | null

export type CommitFailure =
  /** Nothing is staged, and this is not an amend. */
  | { readonly kind: "nothing-to-commit" }
  /** An amend on a branch with no commit yet. */
  | { readonly kind: "nothing-to-amend" }
  /** A pre-commit or commit-msg hook refused: its output is the details. */
  | { readonly kind: "hook-failed"; readonly details: Details }
  /** `user.name` or `user.email` is not set. */
  | { readonly kind: "identity-unknown"; readonly details: Details }
  /** Unmerged files must be resolved first. */
  | { readonly kind: "unmerged-files" }

/** The commit HEAD points at, as an amend would replace it. */
export interface LastCommit {
  readonly sha: CommitSha
  /** The whole message. */
  readonly message: string
  /** A remote branch holds it: amending rewrites a commit others may have. */
  readonly pushed: boolean
}
