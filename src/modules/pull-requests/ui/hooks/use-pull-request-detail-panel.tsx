import { useActiveRepository } from "@/modules/repositories"
import type { DetailPanel } from "@/shared/ui/module"

import { PullRequestDetailPanel } from "../components/pull-request-detail-panel"
import { usePullRequestShown } from "./use-pull-request-target"

/**
 * The pull request screen's detail panel, while one of the repository's
 * pull requests is open.
 */
export function usePullRequestDetailPanel(): DetailPanel | null {
  const shown = usePullRequestShown(useActiveRepository())
  return shown.kind === "none"
    ? null
    : { content: <PullRequestDetailPanel shown={shown} /> }
}
