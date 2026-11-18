import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { BranchName } from "../../domain/branch-name"
import type {
  FetchFailure,
  ForcePushFailure,
  ForcePushRequest,
  Pushed,
  PushFailure,
} from "../../domain/operations"

/**
 * Brings the remotes' branches in and sends local ones out. An outcome git
 * may answer is a `Result`; anything else rejects with a GatewayError.
 */
export interface RemoteSync {
  /** Every remote, pruning the branches deleted there. */
  fetch(repository: RepositoryPath): Promise<Result<null, FetchFailure>>
  /** To its upstream, or to `origin` as its new upstream. */
  push(
    repository: RepositoryPath,
    branch: BranchName
  ): Promise<Result<Pushed, PushFailure>>
  /** As push, replacing the remote branch only if it is still as seen. */
  forcePush(
    repository: RepositoryPath,
    request: ForcePushRequest
  ): Promise<Result<Pushed, ForcePushFailure>>
}
