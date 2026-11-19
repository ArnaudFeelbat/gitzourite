import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { MergeSource } from "../../domain/merge"

/** The integration module's query keys; every write invalidates through it. */
export const integrationKeys = {
  all: () => ["integration"] as const,
  /** Everything read of one repository. */
  of: (path: RepositoryPath | null) =>
    [...integrationKeys.all(), path] as const,
  /** Null while no repository is shown, so the query waits. */
  status: (path: RepositoryPath | null) =>
    [...integrationKeys.of(path), "status"] as const,
  preview: (path: RepositoryPath | null, source: MergeSource | null) =>
    [...integrationKeys.of(path), "preview", source] as const,
  rewriteTarget: (path: RepositoryPath | null, commit: CommitSha | null) =>
    [...integrationKeys.of(path), "rewrite-target", commit] as const,
}
