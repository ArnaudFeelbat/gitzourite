import type { RepositoryPath } from "@/modules/repositories"

import type { CommitInspector } from "../../application/ports/commit-inspector"
import type { CommitSha } from "../../domain/commit"
import type { CommitDetail } from "../../domain/commit-detail"
import type { DiffRequest, FileDiff } from "../../domain/file-diff"
import { askRust } from "./answer"
import { commitDetailDto, fileDiffDto } from "./dto"
import { commitDetailFromDto, fileDiffFromDto } from "./mapper"

/** Looks at a commit through the commands of src-tauri/src/commands.rs. */
export class TauriCommitInspector implements CommitInspector {
  detail(repository: RepositoryPath, sha: CommitSha): Promise<CommitDetail> {
    return askRust(
      "commit_detail",
      { path: repository, sha },
      commitDetailDto,
      commitDetailFromDto
    )
  }

  fileDiff(
    repository: RepositoryPath,
    { sha, path, oldPath }: DiffRequest
  ): Promise<FileDiff> {
    return askRust(
      "file_diff",
      { path: repository, sha, file: { path, oldPath } },
      fileDiffDto,
      fileDiffFromDto
    )
  }
}
