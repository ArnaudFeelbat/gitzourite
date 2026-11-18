import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { IntegrationOutcome, PullFailure } from "../../domain/outcome"
import type { PullIntoRequest, PullMode } from "../../domain/pull"

/**
 * Brings a remote branch's commits into a local branch. An outcome git may
 * answer is a `Result`; anything else rejects with a GatewayError.
 */
export interface Puller {
  /** The branch checked out, from its upstream. */
  pullCurrent(
    repository: RepositoryPath,
    mode: PullMode
  ): Promise<Result<IntegrationOutcome, PullFailure>>
  /**
   * A remote branch into a local one; into a branch not checked out, only
   * as a fast-forward, `done` then naming that branch's new tip.
   */
  pullInto(
    repository: RepositoryPath,
    request: PullIntoRequest
  ): Promise<Result<IntegrationOutcome, PullFailure>>
}
