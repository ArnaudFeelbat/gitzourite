import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { IntegrationOutcome, RevertFailure } from "../../domain/outcome"

/**
 * Undoes a commit on HEAD with a new commit, a merge commit against its
 * first parent. An outcome git may answer is a `Result`; anything else (a
 * commit gone) rejects with a GatewayError.
 */
export interface Reverter {
  revert(
    repository: RepositoryPath,
    commit: CommitSha
  ): Promise<Result<IntegrationOutcome, RevertFailure>>
}
