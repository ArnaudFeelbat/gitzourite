import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { OperationStatus } from "../../domain/operation"
import type {
  AbortFailure,
  ContinueFailure,
  IntegrationOutcome,
  ResolveFailure,
} from "../../domain/outcome"

/**
 * Reads the operation stopped in progress and sees it through: files marked
 * resolved, then continued or aborted. An outcome git may answer is a
 * `Result`; anything else rejects with a GatewayError.
 */
export interface ConflictResolver {
  status(repository: RepositoryPath): Promise<OperationStatus>
  /** Stages the unmerged `path` as it is in the work tree. */
  markResolved(
    repository: RepositoryPath,
    path: string
  ): Promise<Result<null, ResolveFailure>>
  /** `done`, or `conflicted` when the next commit stops again. */
  continue(
    repository: RepositoryPath
  ): Promise<Result<IntegrationOutcome, ContinueFailure>>
  /** Puts the branch, the index and the files back as they were before. */
  abort(repository: RepositoryPath): Promise<Result<null, AbortFailure>>
}
