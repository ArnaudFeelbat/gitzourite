import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { CherryPickRequest } from "../../domain/cherry-pick"
import type {
  CherryPickFailure,
  IntegrationOutcome,
} from "../../domain/outcome"

/**
 * Applies commits onto the branch checked out, oldest first. An outcome
 * git may answer is a `Result`; anything else (a merge commit, a commit
 * gone) rejects with a GatewayError.
 */
export interface CherryPicker {
  cherryPick(
    repository: RepositoryPath,
    request: CherryPickRequest
  ): Promise<Result<IntegrationOutcome, CherryPickFailure>>
}
