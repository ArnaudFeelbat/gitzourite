import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type {
  CommitFailure,
  CommitRequest,
  Committed,
  LastCommit,
} from "../../domain/commit"

/**
 * Records the staged changes as a commit. A refusal git may answer is a
 * `Result`; anything else rejects with a GatewayError.
 */
export interface Committer {
  commit(
    repository: RepositoryPath,
    request: CommitRequest
  ): Promise<Result<Committed, CommitFailure>>
  /** HEAD's commit, or null on a branch with no commit yet. */
  lastCommit(repository: RepositoryPath): Promise<LastCommit | null>
}
