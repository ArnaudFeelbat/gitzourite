import { useSearchParams } from "react-router"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import { withSelection } from "./history-search"

/**
 * Selects a commit of the graph from outside the history, as a branch
 * picked in the sidebar selects its tip: in place, as the graph's own
 * moves are.
 */
export function useSelectCommit(): (
  repository: RepositoryPath,
  sha: CommitSha
) => void {
  const [, setSearch] = useSearchParams()
  return (repository, sha) => {
    setSearch((current) => withSelection(current, repository, sha), {
      replace: true,
    })
  }
}
