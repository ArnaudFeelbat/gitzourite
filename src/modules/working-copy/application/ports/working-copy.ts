import type { FileDiff } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type {
  FileChange,
  WorkingDiffRequest,
  WorkingCopyStatus,
} from "../../domain/working-copy-status"

/**
 * Reads a repository's working copy and moves its changes in and out of
 * the index. Every method rejects with a GatewayError when git fails; an
 * unmerged file is never staged here (`conflict`).
 */
export interface WorkingCopy {
  status(repository: RepositoryPath): Promise<WorkingCopyStatus>
  /** Stages an unstaged change, a deletion or an untracked file included. */
  stage(repository: RepositoryPath, change: FileChange): Promise<void>
  /** Unstages a staged change; a rename puts both of its paths back. */
  unstage(repository: RepositoryPath, change: FileChange): Promise<void>
  /** Stages every change but the unmerged files. */
  stageAll(repository: RepositoryPath): Promise<void>
  unstageAll(repository: RepositoryPath): Promise<void>
  diff(
    repository: RepositoryPath,
    request: WorkingDiffRequest
  ): Promise<FileDiff>
}
