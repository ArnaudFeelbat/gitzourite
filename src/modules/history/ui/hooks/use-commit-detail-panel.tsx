import { useSearchParams } from "react-router"

import { useActiveRepository } from "@/modules/repositories"
import { usePinnedRows } from "@/shared/ui/hooks/use-graph-pinned-rows"
import type { DetailPanel } from "@/shared/ui/module"

import { CommitDetailPanel } from "../components/commit-detail-panel"
import { focusGraphState } from "./graph-focus"
import {
  pinnedFromSearch,
  selectionFromSearch,
  withoutSelection,
} from "./history-search"

/**
 * The history screen's detail panel: the selected commit, or the pinned
 * row selected in its place, whose panel is its module's. None while
 * nothing is selected, or while the pinned row named is gone.
 */
export function useCommitDetailPanel(): DetailPanel | null {
  const repository = useActiveRepository()
  const [search, setSearch] = useSearchParams()
  const pinnedRows = usePinnedRows()
  if (repository === null) {
    return null
  }
  // In place, as the graph's own moves are; the graph takes the keyboard.
  const close = () => {
    setSearch(withoutSelection, { replace: true, state: focusGraphState })
  }
  const pinned = pinnedFromSearch(search, repository.path)
  if (pinned !== null) {
    const row = pinnedRows.find(
      ({ id, repository: path }) => id === pinned && path === repository.path
    )
    return row === undefined ? null : { content: row.detailPanel, close }
  }
  const selected = selectionFromSearch(search, repository.path)
  return selected === null
    ? null
    : {
        content: (
          // Another commit starts from its own state.
          <CommitDetailPanel
            key={selected}
            repository={repository}
            sha={selected}
          />
        ),
        close,
      }
}
