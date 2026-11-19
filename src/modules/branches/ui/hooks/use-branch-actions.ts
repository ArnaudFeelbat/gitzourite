import { createContext, useContext } from "react"

import type { CommitSha } from "@/modules/history"

import type { LocalBranch } from "../../domain/branch"
import type { BranchName } from "../../domain/branch-name"
import type {
  BranchStart,
  CheckoutTarget,
  ResetRequest,
} from "../../domain/operations"

/** Where a new branch would start, and how the dialog names that place. */
export interface CreateStart {
  readonly start: BranchStart
  readonly label: string
}

/**
 * The branch operations the sidebar, the toolbar and the palette share. One
 * set for the whole window, so an operation running is running everywhere
 * and cannot be sent twice from another place.
 */
export interface BranchActions {
  readonly checkout: (target: CheckoutTarget) => void
  /** Checks a commit out as a detached HEAD, on no branch. */
  readonly checkoutCommit: (sha: CommitSha) => void
  /** A checkout, of a branch or a commit, is running. */
  readonly checkingOut: boolean
  /** Opens the dialog that names the new branch. */
  readonly startCreate: (start: CreateStart) => void
  /** Asks to confirm, then deletes; asks again if it is not merged. */
  readonly startDelete: (branch: LocalBranch) => void
  /**
   * Moves the branch checked out to a commit. A soft or a mixed reset runs
   * at once; a hard one asks to confirm first.
   */
  readonly reset: (request: ResetRequest) => void
  readonly resetting: boolean
  /** A rejected push offers a force push, except for main and master. */
  readonly push: (branch: BranchName) => void
  readonly pushing: boolean
  readonly fetch: () => void
  readonly fetching: boolean
}

// The provider lives in branches-provider.tsx, so that each file exports
// either components or hooks, which Fast Refresh needs.
export const BranchActionsContext = createContext<BranchActions | null>(null)

export function useBranchActions(): BranchActions {
  const actions = useContext(BranchActionsContext)
  if (actions === null) {
    throw new Error("useBranchActions must be used inside <BranchesProvider>")
  }
  return actions
}
