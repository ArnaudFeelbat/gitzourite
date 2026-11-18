import { useNavigate, useSearchParams } from "react-router"

import { focusGraphState } from "@/modules/history"

import {
  CHANGES_PATH,
  openChangeFromSearch,
  withOpenChange,
  type OpenChange,
} from "./working-copy-search"

export interface OpenChangeControls {
  /** The file whose diff shows in the centre panel, if any. */
  readonly open: OpenChange | null
  /** Opens a file's diff: a step the back button undoes. */
  readonly openChange: (change: OpenChange) => void
  /** Back to the graph, the work in progress still selected. */
  readonly closeChange: () => void
}

export function useOpenChange(): OpenChangeControls {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  return {
    open: openChangeFromSearch(search),
    openChange: (change) => {
      void navigate({
        pathname: CHANGES_PATH,
        search: withOpenChange(search, change).toString(),
      })
    },
    closeChange: () => {
      void navigate(
        { pathname: "/", search: withOpenChange(search, null).toString() },
        // The graph takes the keyboard back, as after a commit's diff.
        { replace: true, state: focusGraphState }
      )
    },
  }
}
