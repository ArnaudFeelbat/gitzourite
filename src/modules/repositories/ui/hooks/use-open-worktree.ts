import type { RepositoryPath } from "../../domain/path"
import { useOpenRepositories } from "./use-repository"
import { useFocusRepository, useOpenRepository } from "./use-workspace"

/**
 * Shows a work tree of the repository shown in a tab: its tab when it is
 * open already, else a new one. Asked again while it opens, it waits.
 */
export function useOpenWorktree(): (path: RepositoryPath) => void {
  const openRepositories = useOpenRepositories()
  const focus = useFocusRepository()
  const open = useOpenRepository()
  return (path) => {
    if (openRepositories.some((repository) => repository.path === path)) {
      focus(path)
    } else if (!open.isPending) {
      open.mutate({ kind: "worktree", path })
    }
  }
}
