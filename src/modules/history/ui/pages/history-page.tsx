import { WorkspacePage } from "@/modules/repositories"

import { HistoryView } from "../components/history-view"

/**
 * The centre panel: the workspace's own states (no repository open, one
 * being read or gone), and the open repository's history.
 */
export function HistoryPage() {
  return (
    <WorkspacePage>
      {(repository) => (
        <HistoryView key={repository.path} repository={repository} />
      )}
    </WorkspacePage>
  )
}
