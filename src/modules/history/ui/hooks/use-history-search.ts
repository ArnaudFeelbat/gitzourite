import { useSearchParams } from "react-router"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import type { HistoryQuery } from "../../domain/history-query"
import {
  queryFromSearch,
  selectionFromSearch,
  withQuery,
  withSelection,
} from "./history-search"

export interface HistorySearch {
  readonly query: HistoryQuery
  readonly setQuery: (query: HistoryQuery) => void
  readonly selected: CommitSha | null
  readonly select: (sha: CommitSha | null) => void
}

/**
 * The history's filter and selection, read from and written to the
 * address. Written in place: moving through commits with the arrow keys
 * must not fill the back history.
 */
export function useHistorySearch(repository: RepositoryPath): HistorySearch {
  const [search, setSearch] = useSearchParams()
  return {
    query: queryFromSearch(search),
    setQuery: (query) => {
      setSearch((current) => withQuery(current, query), { replace: true })
    },
    selected: selectionFromSearch(search, repository),
    select: (sha) => {
      setSearch((current) => withSelection(current, repository, sha), {
        replace: true,
      })
    },
  }
}
