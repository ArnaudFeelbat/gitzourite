import { createContext, useContext } from "react"

import type { MenuAction } from "../lib/menu-action"

/** A commit of the graph's selection, in plain strings. */
interface CommitMenuCommit {
  /** The full id. */
  readonly sha: string
  /** The message's first line. */
  readonly subject: string
  /** The full ids of its parents, the first parent first. */
  readonly parents: readonly string[]
  readonly committedAt: Date
}

/**
 * The commits a graph's context menu was opened on, in plain strings:
 * shared/ cannot name the history module's types.
 */
export interface CommitMenuSubject {
  /** The selection, in the graph's order: newest first. Never empty. */
  readonly commits: readonly CommitMenuCommit[]
}

/** What every module adds to the menu of the commits selected. */
export type CommitMenuActions = (
  selection: CommitMenuSubject
) => readonly MenuAction[]

const NO_ACTIONS: CommitMenuActions = () => []

/**
 * Every module's entries for the commits' menu. The app provides them from
 * the modules' `useCommitMenuActions`: shared/ cannot list the modules, and
 * the history module may not import the modules that add entries.
 */
export const CommitMenuActionsContext =
  createContext<CommitMenuActions>(NO_ACTIONS)

/** The other modules' entries for the commits' menu; none outside the app. */
export function useContributedCommitActions(): CommitMenuActions {
  return useContext(CommitMenuActionsContext)
}
