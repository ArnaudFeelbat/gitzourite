import { createContext, useContext } from "react"

import type { BranchName } from "@/shared/domain"

import type { RepositoryPath } from "../../domain/path"

/**
 * A linked work tree asked to be removed, from a branch's menu or the
 * sidebar's work trees: the repository shown, the work tree's root, and the
 * branch it checks out, null when HEAD is detached there. `afterRemoval`,
 * when set, is what follows once the work tree is gone (deleting that
 * branch); the confirmation then names it too. `force` goes straight to
 * the forced removal's confirmation, which says what is lost.
 */
export interface RemoveWorktreeRequest {
  readonly repository: RepositoryPath
  readonly worktree: RepositoryPath
  readonly branch: BranchName | null
  readonly afterRemoval: (() => void) | null
  readonly force: boolean
}

/**
 * Opens the confirmation that removes a linked work tree. Shared through a
 * context because the branches' menus open it, and the dialogs live with
 * the module's other dialogs in components/repository-dialogs.tsx.
 */
export const StartRemoveWorktreeContext = createContext<
  ((request: RemoveWorktreeRequest) => void) | null
>(null)

export function useStartRemoveWorktree(): (
  request: RemoveWorktreeRequest
) => void {
  const start = useContext(StartRemoveWorktreeContext)
  if (start === null) {
    throw new Error(
      "useStartRemoveWorktree must be used inside <RepositoryDialogs>"
    )
  }
  return start
}
