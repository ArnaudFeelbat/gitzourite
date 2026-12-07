import type {
  ChangedFile,
  CommitSha,
  DiffRequest,
  FileDiff,
} from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { Stash } from "../../domain/stash"

/**
 * The stashes, and what each holds. A failure rejects with a GatewayError;
 * a stash no longer there, with one of kind `not-found`.
 */
export interface StashCatalog {
  /** Newest first: `stash@{0}` first. None when nothing was stashed. */
  list(repository: RepositoryPath): Promise<readonly Stash[]>
  /**
   * The files the stash holds, by path: its changes to tracked files
   * against its base, and the untracked files it took, as added.
   */
  files(
    repository: RepositoryPath,
    stash: CommitSha
  ): Promise<readonly ChangedFile[]>
  /** One file's diff: `request.sha` is the stash's. */
  fileDiff(repository: RepositoryPath, request: DiffRequest): Promise<FileDiff>
}
