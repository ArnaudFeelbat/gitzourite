import { createContext, useContext } from "react"

import type { MenuEntry } from "../lib/menu-action"

/** A local branch pointing at a commit of the menu. */
interface CommitMenuLocalBranch {
  readonly name: string
  /** It is the branch checked out. */
  readonly isHead: boolean
  /** The remote branch it tracks; null when none, or when it is gone. */
  readonly upstream: {
    readonly remote: string
    readonly name: string
  } | null
}

/** A remote branch pointing at a commit of the menu: `origin`, `feat/x`. */
interface CommitMenuRemoteBranch {
  readonly remote: string
  readonly name: string
}

/** A commit of the graph's selection, in plain strings. */
interface CommitMenuCommit {
  /** The full id. */
  readonly sha: string
  /** The message's first line. */
  readonly subject: string
  /** The full ids of its parents, the first parent first. */
  readonly parents: readonly string[]
  readonly committedAt: Date
  /** HEAD resolves to it, through a branch or detached. */
  readonly isHead: boolean
  /** The local branches pointing at it, in refname order. */
  readonly localBranches: readonly CommitMenuLocalBranch[]
  /** The remote branches the graph labels it with, in refname order. */
  readonly remoteBranches: readonly CommitMenuRemoteBranch[]
  /** The tags the graph labels it with (`v1.0`), in refname order. */
  readonly tags: readonly string[]
}

/**
 * What HEAD is on while the menu shows: a branch, a detached commit, or
 * not known, as before the refs were read.
 */
export type CommitMenuHead =
  | { readonly kind: "branch"; readonly name: string }
  | { readonly kind: "detached" }
  | { readonly kind: "unknown" }

/**
 * The commits a graph's context menu was opened on, in plain strings:
 * shared/ cannot name the history module's types.
 */
export interface CommitMenuSubject {
  /** The selection, in the graph's order: newest first. Never empty. */
  readonly commits: readonly CommitMenuCommit[]
  readonly head: CommitMenuHead
}

/** What every module adds to the menu of the commits selected. */
export type CommitMenuActions = (
  selection: CommitMenuSubject
) => readonly MenuEntry[]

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
