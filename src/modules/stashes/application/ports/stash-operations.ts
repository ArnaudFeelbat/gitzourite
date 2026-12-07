import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type {
  StashApplyFailure,
  StashDropFailure,
  StashOutcome,
  StashPushFailure,
} from "../../domain/stash"

/**
 * Pushes, applies, pops and drops stashes, each named by its id. An outcome
 * git may answer is a `Result`; anything else rejects with a GatewayError.
 */
export interface StashOperations {
  /** Stashes every change, untracked files included, with git's message. */
  push(repository: RepositoryPath): Promise<Result<null, StashPushFailure>>
  /** Applies the stash on the working copy and keeps it. */
  apply(
    repository: RepositoryPath,
    stash: CommitSha
  ): Promise<Result<StashOutcome, StashApplyFailure>>
  /**
   * Applies the stash, or the newest one when null, then drops it; one
   * that conflicts is kept.
   */
  pop(
    repository: RepositoryPath,
    stash: CommitSha | null
  ): Promise<Result<StashOutcome, StashApplyFailure>>
  /** Deletes the stash. */
  drop(
    repository: RepositoryPath,
    stash: CommitSha
  ): Promise<Result<null, StashDropFailure>>
}
