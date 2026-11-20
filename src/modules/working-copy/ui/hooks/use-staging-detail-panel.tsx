import { useNavigate, useSearchParams } from "react-router"

import { focusGraphState, withoutSelection } from "@/modules/history"
import type { DetailPanel } from "@/shared/ui/module"

import { StagingPanel } from "../components/staging-panel"
import { withOpenChange } from "./working-copy-search"

/**
 * The detail panel while a working-copy file's diff shows: the staging
 * area it was opened from. Closed, the graph shows with nothing selected.
 */
export function useStagingDetailPanel(): DetailPanel {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  return {
    content: <StagingPanel />,
    close: () => {
      void navigate(
        {
          pathname: "/",
          search: withoutSelection(withOpenChange(search, null)).toString(),
        },
        { replace: true, state: focusGraphState }
      )
    },
  }
}
