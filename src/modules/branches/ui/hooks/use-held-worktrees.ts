import {
  useActiveRepository,
  useWorktrees,
  type RepositoryPath,
} from "@/modules/repositories"

/** Another work tree of the repository shown, where a branch is checked out. */
export interface HeldWorktree {
  /** The repository shown, which the work tree belongs with. */
  readonly repository: RepositoryPath
  /** The other work tree's root. */
  readonly path: RepositoryPath
  /** It is a linked work tree, which can be removed; the main one cannot. */
  readonly removable: boolean
}

/**
 * Where else each local branch is checked out: the other work tree that
 * holds it, or null when none does. HEAD's branch is held by the work tree
 * shown, never elsewhere. Before the work trees are read, none is.
 */
export function useHeldWorktrees(): (branch: {
  readonly name: string
  readonly isHead: boolean
}) => HeldWorktree | null {
  const repository = useActiveRepository()
  const worktrees = useWorktrees(repository?.path ?? null).data ?? []
  return ({ name, isHead }) => {
    if (repository === null || isHead) {
      return null
    }
    // Git lists the main work tree first.
    const index = worktrees.findIndex(({ branch }) => branch === name)
    const holder = worktrees[index]
    if (holder === undefined || holder.path === repository.path) {
      return null
    }
    return {
      repository: repository.path,
      path: holder.path,
      removable: index > 0,
    }
  }
}
