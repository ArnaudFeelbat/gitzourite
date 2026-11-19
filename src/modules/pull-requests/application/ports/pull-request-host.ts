import type { CommitSha } from "@/modules/history"

import type { PullRequestCommit, PullRequestFile } from "../../domain/changes"
import type { Check } from "../../domain/checks"
import type { GitHubRepository } from "../../domain/github-repository"
import type {
  PullRequestDetail,
  PullRequestNumber,
  PullRequestSummary,
} from "../../domain/pull-request"
import type { PullRequestReviews } from "../../domain/reviews"

/**
 * Reads a GitHub repository's pull requests. Rejects with a GatewayError:
 * `unauthorized` without a token or with one GitHub refuses, `not-found`
 * for a repository or a pull request the token cannot see.
 */
export interface PullRequestHost {
  /** The open pull requests, most recently updated first. */
  openPullRequests(
    repository: GitHubRepository
  ): Promise<readonly PullRequestSummary[]>
  pullRequest(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<PullRequestDetail>
  /** The checks of a commit, a pull request's head: runs and statuses. */
  checks(
    repository: GitHubRepository,
    head: CommitSha
  ): Promise<readonly Check[]>
  reviews(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<PullRequestReviews>
  /** Its commits, oldest first. */
  commits(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<readonly PullRequestCommit[]>
  /** The files it changes, with their diffs, as GitHub lists them. */
  files(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<readonly PullRequestFile[]>
}
