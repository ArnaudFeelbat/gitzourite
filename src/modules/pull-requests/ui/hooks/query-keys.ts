import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { PullRequestNumber } from "../../domain/pull-request"

/**
 * The pull requests' query keys, under the local repository they belong
 * to, so Refresh reads a repository's again in one invalidation.
 */
export const pullRequestsKeys = {
  all: () => ["pull-requests"] as const,
  /** Whether the app can call GitHub: the same for every repository. */
  signIn: () => [...pullRequestsKeys.all(), "sign-in"] as const,
  repository: (path: RepositoryPath | null) =>
    [...pullRequestsKeys.all(), "repository", path] as const,
  origin: (path: RepositoryPath | null) =>
    [...pullRequestsKeys.repository(path), "origin"] as const,
  open: (path: RepositoryPath | null) =>
    [...pullRequestsKeys.repository(path), "open"] as const,
  /** Which merge methods the repository's settings on GitHub allow. */
  mergeMethods: (path: RepositoryPath | null) =>
    [...pullRequestsKeys.repository(path), "merge-methods"] as const,
  /** Null while no pull request is shown: such a read waits. */
  pullRequest: (
    path: RepositoryPath | null,
    number: PullRequestNumber | null
  ) => [...pullRequestsKeys.repository(path), "pull-request", number] as const,
  detail: (path: RepositoryPath | null, number: PullRequestNumber | null) =>
    [...pullRequestsKeys.pullRequest(path, number), "detail"] as const,
  /** Checks belong to a head: a push brings new ones. */
  checks: (
    path: RepositoryPath,
    number: PullRequestNumber,
    head: CommitSha | null
  ) => [...pullRequestsKeys.pullRequest(path, number), "checks", head] as const,
  reviews: (path: RepositoryPath, number: PullRequestNumber) =>
    [...pullRequestsKeys.pullRequest(path, number), "reviews"] as const,
  commits: (path: RepositoryPath, number: PullRequestNumber) =>
    [...pullRequestsKeys.pullRequest(path, number), "commits"] as const,
  files: (path: RepositoryPath, number: PullRequestNumber) =>
    [...pullRequestsKeys.pullRequest(path, number), "files"] as const,
}
