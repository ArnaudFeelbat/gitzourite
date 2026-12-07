import {
  changedFileDto,
  fileDiffDto,
  fileDiffFromDto,
  type ChangedFile,
  type CommitSha,
  type DiffRequest,
  type FileDiff,
} from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { StashCatalog } from "../../application/ports/stash-catalog"
import type { Stash } from "../../domain/stash"
import { askRust } from "./answer"
import { stashListDto } from "./dto"
import { stashesFromDto } from "./mapper"

const changedFilesDto = changedFileDto.array()

/** Reads the stashes through src-tauri/src/commands.rs. */
export class TauriStashCatalog implements StashCatalog {
  list(repository: RepositoryPath): Promise<readonly Stash[]> {
    return askRust(
      "list_stashes",
      { path: repository },
      stashListDto,
      stashesFromDto
    )
  }

  files(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<readonly ChangedFile[]> {
    return askRust(
      "stash_files",
      { path: repository, sha },
      changedFilesDto,
      (files) => files
    )
  }

  fileDiff(
    repository: RepositoryPath,
    { sha, path, oldPath }: DiffRequest
  ): Promise<FileDiff> {
    return askRust(
      "stash_file_diff",
      { path: repository, sha, file: { path, oldPath } },
      fileDiffDto,
      fileDiffFromDto
    )
  }
}
