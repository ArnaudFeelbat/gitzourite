import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { BranchName } from "../../domain/branch-name"
import type {
  CheckedOut,
  CheckoutFailure,
  CheckoutTarget,
  CommitCheckoutFailure,
  CreateBranchFailure,
  CreateBranchRequest,
  DeleteBranchFailure,
  DeleteBranchRequest,
  ResetFailure,
  ResetRequest,
} from "../../domain/operations"

/**
 * Changes a repository's local branches. An outcome git may answer is a
 * `Result`; anything else rejects with a GatewayError.
 */
export interface BranchOperations {
  checkout(
    repository: RepositoryPath,
    target: CheckoutTarget
  ): Promise<Result<CheckedOut, CheckoutFailure>>
  /**
   * Checks the commit out as a detached HEAD, on no branch; answers the
   * commit HEAD now points at.
   */
  checkoutCommit(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<CommitSha, CommitCheckoutFailure>>
  create(
    repository: RepositoryPath,
    request: CreateBranchRequest
  ): Promise<Result<BranchName, CreateBranchFailure>>
  delete(
    repository: RepositoryPath,
    request: DeleteBranchRequest
  ): Promise<Result<BranchName, DeleteBranchFailure>>
  /**
   * Moves the branch checked out to a commit (`git reset`); answers the
   * commit it now points at. Refused when HEAD is no longer on that branch.
   */
  reset(
    repository: RepositoryPath,
    request: ResetRequest
  ): Promise<Result<CommitSha, ResetFailure>>
}
