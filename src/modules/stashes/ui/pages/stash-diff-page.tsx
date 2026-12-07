import { WorkspacePage } from "@/modules/repositories"

import { StashDiffView } from "../components/stash-diff-view"

/**
 * The centre panel while a stash's file is open: the workspace's own
 * states, then the file's diff.
 */
export function StashDiffPage() {
  return (
    <WorkspacePage>
      {(repository) => (
        <StashDiffView key={repository.path} repository={repository.path} />
      )}
    </WorkspacePage>
  )
}
