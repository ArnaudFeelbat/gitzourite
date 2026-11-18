import type { BranchName } from "@/modules/branches"

/** How the commits pulled are brought into the branch. */
export type PullMode =
  /** A fast-forward when possible, else a merge commit. */
  | "merge"
  /** The branch's own commits replayed on top of the ones pulled. */
  | "rebase"
  /** Only a fast-forward; a branch with commits of its own is refused. */
  | "fast-forward"

export const PULL_MODES: readonly PullMode[] = [
  "merge",
  "rebase",
  "fast-forward",
]

/** What the toolbar's Pull does until another mode is picked. */
export const DEFAULT_PULL_MODE: PullMode = "merge"

/** "Pull `remote`/`name` into `into`". */
export interface PullIntoRequest {
  readonly remote: string
  readonly name: BranchName
  readonly into: BranchName
  /** Whether `into` is the branch checked out. */
  readonly intoCheckedOut: boolean
  readonly mode: PullMode
}

/**
 * The modes a pull into a branch may use: a branch not checked out can
 * only be fast-forwarded, git having no work tree to merge it in.
 */
export function pullModesFor(intoCheckedOut: boolean): readonly PullMode[] {
  return intoCheckedOut ? PULL_MODES : ["fast-forward"]
}
