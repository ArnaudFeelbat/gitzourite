import type { RepositoryPath } from "@/modules/repositories"

import type { WorkingDiffRequest } from "../../domain/working-copy-status"

/** The working copy's query keys; every write invalidates through it. */
export const workingCopyKeys = {
  all: () => ["working-copy"] as const,
  /** Everything read of one repository's working copy. */
  repository: (path: RepositoryPath | null) =>
    [...workingCopyKeys.all(), path] as const,
  /** Null while no repository is shown, so the query waits. */
  status: (path: RepositoryPath | null) =>
    [...workingCopyKeys.repository(path), "status"] as const,
  /** HEAD's commit, which an amend replaces. */
  lastCommit: (path: RepositoryPath) =>
    [...workingCopyKeys.repository(path), "last-commit"] as const,
  diff: (path: RepositoryPath, request: WorkingDiffRequest) =>
    [
      ...workingCopyKeys.repository(path),
      "diff",
      request.side,
      request.path,
      request.oldPath,
    ] as const,
}
