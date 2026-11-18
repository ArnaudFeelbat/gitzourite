import { WorkspacePage } from "@/modules/repositories"

import { WorkingDiffView } from "../components/working-diff-view"

/**
 * The centre panel while a working-copy file is open: the workspace's own
 * states, then the file's diff.
 */
export function WorkingDiffPage() {
  return (
    <WorkspacePage>
      {(repository) => (
        <WorkingDiffView key={repository.path} repository={repository.path} />
      )}
    </WorkspacePage>
  )
}
