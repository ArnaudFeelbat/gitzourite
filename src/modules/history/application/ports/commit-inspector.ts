import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import type { CommitDetail } from "../../domain/commit-detail"
import type { DiffRequest, FileDiff } from "../../domain/file-diff"

/**
 * One commit, looked at closely: its message and files, and the diff of
 * each file. An unknown commit rejects with a GatewayError of kind
 * `not-found`; any other failure with a GatewayError too.
 */
export interface CommitInspector {
  detail(repository: RepositoryPath, sha: CommitSha): Promise<CommitDetail>
  fileDiff(repository: RepositoryPath, request: DiffRequest): Promise<FileDiff>
}
