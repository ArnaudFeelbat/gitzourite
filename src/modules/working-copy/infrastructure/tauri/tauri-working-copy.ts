import { fileDiffDto, fileDiffFromDto, type FileDiff } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { WorkingCopy } from "../../application/ports/working-copy"
import type {
  FileChange,
  WorkingCopyStatus,
  WorkingDiffRequest,
} from "../../domain/working-copy-status"
import { askRust } from "./answer"
import { nothingDto, workingCopyStatusDto } from "./dto"

const nothing = (): void => undefined

/** The file a staging command names, as Rust's `StagingTarget`. */
function target({ path, oldPath }: FileChange) {
  return { path, oldPath }
}

/** Reads and stages the working copy through src-tauri/src/commands.rs. */
export class TauriWorkingCopy implements WorkingCopy {
  status(repository: RepositoryPath): Promise<WorkingCopyStatus> {
    return askRust(
      "working_copy_status",
      { path: repository },
      workingCopyStatusDto,
      (dto) => dto
    )
  }

  stage(repository: RepositoryPath, change: FileChange): Promise<void> {
    return askRust(
      "stage_file",
      { path: repository, file: target(change) },
      nothingDto,
      nothing
    )
  }

  unstage(repository: RepositoryPath, change: FileChange): Promise<void> {
    return askRust(
      "unstage_file",
      { path: repository, file: target(change) },
      nothingDto,
      nothing
    )
  }

  stageAll(repository: RepositoryPath): Promise<void> {
    return askRust("stage_all", { path: repository }, nothingDto, nothing)
  }

  unstageAll(repository: RepositoryPath): Promise<void> {
    return askRust("unstage_all", { path: repository }, nothingDto, nothing)
  }

  diff(
    repository: RepositoryPath,
    { path, oldPath, side }: WorkingDiffRequest
  ): Promise<FileDiff> {
    return askRust(
      "working_file_diff",
      { path: repository, file: { path, oldPath, side } },
      fileDiffDto,
      fileDiffFromDto
    )
  }
}
