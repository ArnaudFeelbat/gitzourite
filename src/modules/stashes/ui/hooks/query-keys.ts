import type { CommitSha, DiffRequest } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

/** The stashes module's query keys; every write invalidates through it. */
export const stashesKeys = {
  all: () => ["stashes"] as const,
  /** Everything read of one repository's stashes. */
  repository: (path: RepositoryPath | null) =>
    [...stashesKeys.all(), path] as const,
  /** Null while no repository is shown, so the query waits. */
  list: (path: RepositoryPath | null) =>
    [...stashesKeys.repository(path), "list"] as const,
  files: (path: RepositoryPath, sha: CommitSha) =>
    [...stashesKeys.repository(path), "files", sha] as const,
  diff: (path: RepositoryPath, { sha, path: file, oldPath }: DiffRequest) =>
    [...stashesKeys.repository(path), "diff", sha, file, oldPath] as const,
}
