import type { CommitSha } from "@/modules/history"

/**
 * Work put aside with `git stash`. The app acts on a stash by its `sha`,
 * never by its place: `stash@{n}` shifts each time a stash is pushed or
 * dropped, so a place read on screen could name another stash by the time
 * the user acts on it, while an id names the same one or none.
 */
export interface Stash {
  /** Its place now, only for display: `stash@{index}`. */
  readonly index: number
  /** The stash commit's id. */
  readonly sha: CommitSha
  /** The commit the work was stashed on. */
  readonly base: CommitSha
  /** What git wrote: `WIP on main: 1a2b3c4 subject`, `On main: text`. */
  readonly message: string
  /** When it was stashed. */
  readonly date: Date
}

/** How git names a stash by its place: `stash@{0}` for the newest. */
export function stashPlace({ index }: Pick<Stash, "index">): string {
  return `stash@{${index}}`
}

/** How an apply or a pop ended, when git did not refuse it. */
export type StashOutcome =
  /** The work is back in the working copy; a pop dropped the stash. */
  | { readonly kind: "applied" }
  /**
   * It stopped on conflicts in these files, with no operation in progress:
   * they are resolved by hand. A pop kept the stash.
   */
  | { readonly kind: "conflicted"; readonly conflicts: readonly string[] }

/** Git's words, for the collapsible details. */
type Details = string | null

/** No stash has that id any more: dropped or popped since, or none at all. */
type NotFound = { readonly kind: "not-found"; readonly details: Details }
/** Files are left unmerged: they must be resolved first. */
type UnmergedFiles = {
  readonly kind: "unmerged-files"
  readonly details: Details
}
/** A merge, a cherry-pick, a revert or a rebase is stopped in progress. */
type OperationInProgress = {
  readonly kind: "operation-in-progress"
  readonly details: Details
}

/** Why nothing was stashed. */
export type StashPushFailure =
  /** The working copy has no change, tracked or untracked. */
  | { readonly kind: "nothing-to-stash"; readonly details: Details }
  | UnmergedFiles
  | OperationInProgress

/** Why a stash was not applied or popped: nothing changed. */
export type StashApplyFailure =
  | NotFound
  /**
   * Local changes to files the stash changes, or untracked files where it
   * has some, would be lost: git lists them in `details`.
   */
  | { readonly kind: "would-overwrite"; readonly details: Details }
  | UnmergedFiles
  | OperationInProgress

/** Why a stash was not dropped. */
export type StashDropFailure = NotFound
