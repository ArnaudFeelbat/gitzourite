import type { RepositoryPath } from "@/modules/repositories"

/** The tags module's query keys; every write invalidates through it. */
export const tagsKeys = {
  all: () => ["tags"] as const,
  /** Null while no repository is shown, so the query waits. */
  list: (path: RepositoryPath | null) =>
    [...tagsKeys.all(), "list", path] as const,
}
