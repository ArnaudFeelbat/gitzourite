import { createContext, useContext, type RefObject } from "react"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitDraft } from "../../domain/commit-draft"
import type { CommitRequest } from "../../domain/commit"

/**
 * The commit form's draft and its operation. The draft lives above the
 * form, one per repository, so it outlives a trip to a file's diff or to
 * another tab; one commit runs at a time.
 */
export interface CommitActions {
  readonly draftOf: (repository: RepositoryPath) => CommitDraft
  readonly setDraft: (repository: RepositoryPath, draft: CommitDraft) => void
  /**
   * Commits, then empties the draft and reads the repository again; with
   * `cleanAfter`, the new commit is selected, the work in progress gone.
   */
  readonly commit: (
    repository: RepositoryPath,
    request: CommitRequest,
    cleanAfter: boolean
  ) => void
  readonly committing: boolean
  /** The summary field, for the palette's "Commit…" to focus. */
  readonly summaryField: RefObject<HTMLInputElement | null>
  /** Focuses the summary, now or as soon as the form shows. */
  readonly focusSummary: () => void
  /** Whether a focus was asked before the form showed; asking once. */
  readonly takeFocusRequest: () => boolean
}

// The provider lives in working-copy-provider.tsx, so that each file
// exports either components or hooks, which Fast Refresh needs.
export const CommitActionsContext = createContext<CommitActions | null>(null)

export function useCommitActions(): CommitActions {
  const actions = useContext(CommitActionsContext)
  if (actions === null) {
    throw new Error(
      "useCommitActions must be used inside <WorkingCopyProvider>"
    )
  }
  return actions
}
