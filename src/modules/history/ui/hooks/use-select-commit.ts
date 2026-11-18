import { useSearchParams } from "react-router"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import { focusGraphState } from "./graph-focus"
import { withSelection } from "./history-search"

interface SelectCommitOptions {
  /** Also hand the graph the keyboard, as once an operation ends. */
  readonly focusGraph: boolean
}

/**
 * Selects a commit of the graph from outside the history, as a branch
 * picked in the sidebar selects its tip: in place, as the graph's own
 * moves are.
 */
export function useSelectCommit(): (
  repository: RepositoryPath,
  sha: CommitSha,
  options?: SelectCommitOptions
) => void {
  const [, setSearch] = useSearchParams()
  return (repository, sha, options) => {
    setSearch((current) => withSelection(current, repository, sha), {
      replace: true,
      ...(options?.focusGraph === true && { state: focusGraphState }),
    })
  }
}

/**
 * Hands the graph the keyboard, its selection unchanged: what a screen
 * does once the control that had the focus is gone with what it ended.
 */
export function useFocusGraph(): () => void {
  const [, setSearch] = useSearchParams()
  return () => {
    setSearch((current) => current, {
      replace: true,
      state: focusGraphState,
    })
  }
}
