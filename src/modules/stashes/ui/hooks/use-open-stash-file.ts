import { useNavigate, useSearchParams } from "react-router"

import { focusGraphState } from "@/modules/history"

import {
  openStashFileFromSearch,
  STASH_PATH,
  withOpenStashFile,
  type OpenStashFile,
} from "./stash-search"

export interface OpenStashFileControls {
  /** The file whose diff shows in the centre panel, if any. */
  readonly open: OpenStashFile | null
  /** Opens a file's diff: a step the back button undoes. */
  readonly openFile: (file: OpenStashFile) => void
  /** Back to the graph, the stash still selected. */
  readonly closeFile: () => void
}

export function useOpenStashFile(): OpenStashFileControls {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  return {
    open: openStashFileFromSearch(search),
    openFile: (file) => {
      void navigate({
        pathname: STASH_PATH,
        search: withOpenStashFile(search, file).toString(),
      })
    },
    closeFile: () => {
      void navigate(
        { pathname: "/", search: withOpenStashFile(search, null).toString() },
        // The graph takes the keyboard back, as after a commit's diff.
        { replace: true, state: focusGraphState }
      )
    },
  }
}
