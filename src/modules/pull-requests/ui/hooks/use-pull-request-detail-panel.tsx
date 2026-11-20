import { useNavigate, useSearchParams } from "react-router"

import { focusGraphState, withoutSelection } from "@/modules/history"
import { useActiveRepository } from "@/modules/repositories"
import type { DetailPanel } from "@/shared/ui/module"

import { PullRequestDetailPanel } from "../components/pull-request-detail-panel"
import { withoutPullRequest } from "./pull-request-search"
import { usePullRequestShown } from "./use-pull-request-target"

/**
 * The pull request screen's detail panel, while one of the repository's
 * pull requests is open. Closed, the pull request closes too, and the
 * graph shows with nothing selected rather than the commit selected
 * before, whose panel would take this one's place.
 */
export function usePullRequestDetailPanel(): DetailPanel | null {
  const shown = usePullRequestShown(useActiveRepository())
  const [search] = useSearchParams()
  const navigate = useNavigate()
  if (shown.kind === "none") {
    return null
  }
  return {
    content: <PullRequestDetailPanel shown={shown} />,
    close: () => {
      void navigate(
        {
          pathname: "/",
          search: withoutSelection(withoutPullRequest(search)).toString(),
        },
        { replace: true, state: focusGraphState }
      )
    },
  }
}
