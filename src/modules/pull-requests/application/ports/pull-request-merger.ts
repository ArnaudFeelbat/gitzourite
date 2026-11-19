import type { Result } from "@/shared/domain"

import type { GitHubRepository } from "../../domain/github-repository"
import type {
  AllowedMergeMethods,
  MergedPullRequest,
  MergeRefusal,
  MergeRequest,
} from "../../domain/merge"

/**
 * Merges a pull request on GitHub. A refusal GitHub may answer is a
 * `Result`; anything else (no token, a pull request gone) rejects with a
 * GatewayError.
 */
export interface PullRequestMerger {
  /** Which methods the repository's settings allow. */
  allowedMethods(repository: GitHubRepository): Promise<AllowedMergeMethods>
  /**
   * Merges, then deletes the source branch when the request asks: a failed
   * deletion does not undo the merge, it is told in the outcome.
   */
  merge(
    repository: GitHubRepository,
    request: MergeRequest
  ): Promise<Result<MergedPullRequest, MergeRefusal>>
}
