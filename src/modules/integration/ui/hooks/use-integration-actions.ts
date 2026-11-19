import { createContext, useContext } from "react"

import type { BranchName } from "@/modules/branches"
import type { CommitSha } from "@/modules/history"

import type { MergeSource } from "../../domain/merge"
import type { OngoingOperation } from "../../domain/operation"
import type { PullMode } from "../../domain/pull"
import type { PickedCommit } from "../components/cherry-pick-dialog"
import type { RebaseAction } from "../components/rebase-text"
import type { Resolving } from "./use-resolution"

/** "Pull `remote`/`name` into `into`", before the mode is known. */
export interface PullIntoStart {
  readonly remote: string
  readonly name: BranchName
  readonly into: BranchName
  /** Whether `into` is the branch checked out. */
  readonly intoCheckedOut: boolean
}

/**
 * The integration's operations the branch and commit menus, the toolbar,
 * the conflicts' banner and section, and the palette share. One set for the whole window, so an operation running is
 * running everywhere and cannot be sent twice from another place.
 */
export interface IntegrationActions {
  /** Opens the merge dialog; with no source, the dialog asks for one. */
  readonly startMerge: (source: MergeSource | null) => void
  /** How the toolbar's Pull pulls, until another mode is picked. */
  readonly pullMode: PullMode
  /**
   * Pulls the branch checked out from its upstream in `mode`, which
   * becomes the mode of the toolbar's Pull for the session.
   */
  readonly pull: (mode: PullMode) => void
  /**
   * Pulls a remote branch into a local one: into the branch checked out,
   * once a mode is chosen in a dialog; into another, as a fast-forward at
   * once, the only way git can move a branch not checked out.
   */
  readonly startPullInto: (start: PullIntoStart) => void
  readonly pulling: boolean
  /** Opens the dialog that cherry-picks `commits` onto HEAD. */
  readonly startCherryPick: (commits: readonly PickedCommit[]) => void
  /**
   * Reverts `commit` on HEAD at once, a merge commit against its first
   * parent: the revert is a new commit, nothing is lost.
   */
  readonly revert: (commit: CommitSha) => void
  readonly reverting: boolean
  /**
   * Opens the dialog that edits the message of `commit`, a commit of the
   * branch checked out; does nothing while HEAD is on no branch.
   */
  readonly startReword: (commit: CommitSha) => void
  /**
   * Drops `commit`, a commit of the branch checked out, once confirmed, or
   * moves it below its parent, confirmed only when a remote branch holds
   * it; does nothing while HEAD is on no branch.
   */
  readonly startRebase: (action: RebaseAction, commit: PickedCommit) => void
  /** A drop or a move is being asked or run: one at a time. */
  readonly rebasing: boolean
  /** Selects the work in progress, whose panel lists the conflicts. */
  readonly showConflicts: () => void
  /** Opens a file of the work tree in the external editor. */
  readonly openInEditor: (path: string) => void
  /**
   * Stages the unmerged `path` as it is in the work tree, then calls
   * `onSettled` once every view read the repository again.
   */
  readonly markResolved: (path: string, onSettled: () => void) => void
  /** Commits what `operation` stopped on, and goes on with the rest. */
  readonly continueOperation: (operation: OngoingOperation) => void
  /** Asks to confirm aborting `operation`, which then aborts it. */
  readonly startAbort: (operation: OngoingOperation) => void
  /**
   * What of the operation in progress is being done, or null: one thing
   * at a time.
   */
  readonly resolving: Resolving | null
}

// The provider lives in integration-provider.tsx, so that each file exports
// either components or hooks, which Fast Refresh needs.
export const IntegrationActionsContext =
  createContext<IntegrationActions | null>(null)

export function useIntegrationActions(): IntegrationActions {
  const actions = useContext(IntegrationActionsContext)
  if (actions === null) {
    throw new Error(
      "useIntegrationActions must be used inside <IntegrationProvider>"
    )
  }
  return actions
}
