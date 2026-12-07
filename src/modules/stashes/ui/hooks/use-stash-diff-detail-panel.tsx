import { useNavigate, useSearchParams } from "react-router"

import {
  focusGraphState,
  useSelectedCommit,
  withoutSelection,
} from "@/modules/history"
import { useActiveRepository } from "@/modules/repositories"
import type { DetailPanel } from "@/shared/ui/module"

import { StashDetailPanel } from "../components/stash-detail-panel"
import { withOpenStashFile } from "./stash-search"
import { useStashList } from "./use-stashes"

/**
 * The detail panel while a stash's file shows: the stash it was opened
 * from, while it is still there. Closed, the graph shows with nothing
 * selected.
 */
export function useStashDiffDetailPanel(): DetailPanel | null {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const repository = useActiveRepository()
  const path = repository?.path ?? null
  const selected = useSelectedCommit(path)
  const stash = useStashList(path).data?.find(({ sha }) => sha === selected)
  if (path === null || stash === undefined) {
    return null
  }
  return {
    content: (
      <StashDetailPanel key={stash.sha} repository={path} stash={stash} />
    ),
    close: () => {
      void navigate(
        {
          pathname: "/",
          search: withoutSelection(withOpenStashFile(search, null)).toString(),
        },
        { replace: true, state: focusGraphState }
      )
    },
  }
}
