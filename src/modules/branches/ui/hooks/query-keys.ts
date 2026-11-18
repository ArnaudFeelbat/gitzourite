import type { RepositoryPath } from "@/modules/repositories"

/** The branches module's query keys; every write invalidates through it. */
export const branchesKeys = {
  all: () => ["branches"] as const,
  /** Null while no repository is shown, so the query waits. */
  list: (path: RepositoryPath | null) =>
    [...branchesKeys.all(), "list", path] as const,
}
