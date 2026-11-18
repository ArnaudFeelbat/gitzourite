import { useSearchParams } from "react-router"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import type { HistoryQuery } from "../../domain/history-query"
import { focusGraphState } from "./graph-focus"
import {
  fileFromSearch,
  pinnedFromSearch,
  queryFromSearch,
  selectionFromSearch,
  withFile,
  withPinned,
  withQuery,
  withSelection,
  type OpenFile,
} from "./history-search"

export interface HistorySearch {
  readonly query: HistoryQuery
  readonly setQuery: (query: HistoryQuery) => void
  readonly selected: CommitSha | null
  readonly select: (sha: CommitSha | null) => void
  /** The pinned row selected in place of a commit. */
  readonly pinned: string | null
  readonly selectPinned: (id: string) => void
  /** The selected commit's file whose diff shows in place of the graph. */
  readonly file: OpenFile | null
  readonly openFile: (file: OpenFile) => void
  readonly closeFile: () => void
}

/**
 * The history's filter and selection, read from and written to the
 * address. Written in place: moving through commits with the arrow keys
 * must not fill the back history. Opening a diff is a step back can undo.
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
    pinned: pinnedFromSearch(search, repository),
    selectPinned: (id) => {
      setSearch((current) => withPinned(current, repository, id), {
        replace: true,
      })
    },
    file: fileFromSearch(search, repository),
    openFile: (file) => {
      setSearch((current) => withFile(current, file))
    },
    closeFile: () => {
      // The keyboard picks up in the graph where it left.
      setSearch((current) => withFile(current, null), {
        replace: true,
        state: focusGraphState,
      })
    },
  }
}
