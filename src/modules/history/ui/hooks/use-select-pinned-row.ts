import { useSearchParams } from "react-router"

import type { RepositoryPath } from "@/modules/repositories"

import { withPinned } from "./history-search"

/**
 * Selects a row pinned above the graph from outside the history, as the
 * palette shows the work in progress: in place, as the graph's own moves
 * are.
 */
export function useSelectPinnedRow(): (
  repository: RepositoryPath,
  id: string
) => void {
  const [, setSearch] = useSearchParams()
  return (repository, id) => {
    setSearch((current) => withPinned(current, repository, id), {
      replace: true,
    })
  }
}
