import { createContext, useContext } from "react"

import type { BranchName } from "@/shared/domain"

import type { KnownRepository } from "../../domain/repository"

/**
 * What a new work tree is asked to check out, from a commit's menu: the
 * commit detached, a branch on it, or a new branch there, named in the
 * dialog. `commit` is a full id.
 */
export type WorktreeSubject =
  | { readonly kind: "detached"; readonly commit: string }
  | { readonly kind: "branch"; readonly branch: BranchName }
  | { readonly kind: "new-branch"; readonly commit: string }

/** A work tree asked for: the repository it is linked to, and its subject. */
export interface CreateWorktreeRequest {
  readonly repository: KnownRepository
  readonly subject: WorktreeSubject
}

/**
 * Opens the create-worktree dialog. Shared through a context because the
 * commit menu's entries open it, and the dialog lives with the module's
 * other dialogs in components/repository-dialogs.tsx.
 */
export const StartCreateWorktreeContext = createContext<
  ((request: CreateWorktreeRequest) => void) | null
>(null)

export function useStartCreateWorktree(): (
  request: CreateWorktreeRequest
) => void {
  const start = useContext(StartCreateWorktreeContext)
  if (start === null) {
    throw new Error(
      "useStartCreateWorktree must be used inside <RepositoryDialogs>"
    )
  }
  return start
}
