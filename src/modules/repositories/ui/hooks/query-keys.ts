import type { RepositoryPath } from "../../domain/path"

/** The repositories module's query keys; every write invalidates through it. */
export const repositoriesKeys = {
  all: () => ["repositories"] as const,
  workspace: () => [...repositoriesKeys.all(), "workspace"] as const,
  /** Null while no repository is shown, so the query waits. */
  repository: (path: RepositoryPath | null) =>
    [...repositoriesKeys.all(), "repository", path] as const,
  /**
   * The work trees of every repository: a work tree added or removed
   * changes the list each of its siblings shows.
   */
  allWorktrees: () => [...repositoriesKeys.all(), "worktrees"] as const,
  /** The work trees of a repository; null while none is shown. */
  worktrees: (path: RepositoryPath | null) =>
    [...repositoriesKeys.allWorktrees(), path] as const,
}
