import {
  skipToken,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import type { CommitSha } from "@/modules/history"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"

import type { PullRequestCommit, PullRequestFile } from "../../domain/changes"
import type { Check } from "../../domain/checks"
import type { GitHubSignIn } from "../../domain/credentials"
import type {
  GitHubRepository,
  RemoteOrigin,
} from "../../domain/github-repository"
import type {
  PullRequestDetail,
  PullRequestNumber,
  PullRequestSummary,
} from "../../domain/pull-request"
import type { PullRequestReviews } from "../../domain/reviews"
import { mergeabilityPollInterval } from "./mergeability-poll"
import { pullRequestsKeys } from "./query-keys"

/** Which host `origin` names; waits while no repository is shown. */
export function useRepositoryOrigin(
  repository: RepositoryPath | null
): UseQueryResult<RemoteOrigin> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.origin(repository),
    queryFn:
      repository === null
        ? skipToken
        : () => pullRequests.origin.originOf(repository),
  })
}

/** Whether the app can call GitHub; asked only when `needed`. */
export function useGitHubSignIn(needed: boolean): UseQueryResult<GitHubSignIn> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.signIn(),
    queryFn: needed ? () => pullRequests.account.signIn() : skipToken,
  })
}

/** The open pull requests; waits while `gitHub` is null. */
export function useOpenPullRequests(
  repository: RepositoryPath | null,
  gitHub: GitHubRepository | null
): UseQueryResult<readonly PullRequestSummary[]> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.open(repository),
    queryFn:
      gitHub === null
        ? skipToken
        : () => pullRequests.host.openPullRequests(gitHub),
  })
}

/** What a pull request's queries are about. */
export interface PullRequestTarget {
  readonly repository: RepositoryPath
  readonly gitHub: GitHubRepository
  readonly number: PullRequestNumber
}

/**
 * A pull request, read again every few seconds while GitHub is still
 * working out whether it can be merged; waits while `target` is null.
 */
export function usePullRequest(
  target: PullRequestTarget | null
): UseQueryResult<PullRequestDetail> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.detail(
      target?.repository ?? null,
      target?.number ?? null
    ),
    queryFn:
      target === null
        ? skipToken
        : () => pullRequests.host.pullRequest(target.gitHub, target.number),
    refetchInterval: (query) => mergeabilityPollInterval(query.state.data),
  })
}

/** The checks of the pull request's head; waits while it is unknown. */
export function usePullRequestChecks(
  { repository, gitHub, number }: PullRequestTarget,
  head: CommitSha | null
): UseQueryResult<readonly Check[]> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.checks(repository, number, head),
    queryFn:
      head === null ? skipToken : () => pullRequests.host.checks(gitHub, head),
  })
}

export function usePullRequestReviews({
  repository,
  gitHub,
  number,
}: PullRequestTarget): UseQueryResult<PullRequestReviews> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.reviews(repository, number),
    queryFn: () => pullRequests.host.reviews(gitHub, number),
  })
}

export function usePullRequestCommits({
  repository,
  gitHub,
  number,
}: PullRequestTarget): UseQueryResult<readonly PullRequestCommit[]> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.commits(repository, number),
    queryFn: () => pullRequests.host.commits(gitHub, number),
  })
}

/** The files it changes, each with its diff. */
export function usePullRequestFiles({
  repository,
  gitHub,
  number,
}: PullRequestTarget): UseQueryResult<readonly PullRequestFile[]> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.files(repository, number),
    queryFn: () => pullRequests.host.files(gitHub, number),
  })
}

/**
 * Reads everything of the repository's pull requests again, GitHub's data
 * included, and whether the app can call GitHub: the section's retry and
 * the palette's entry.
 */
export function useInvalidatePullRequests(): (
  repository: RepositoryPath
) => Promise<void> {
  const queryClient = useQueryClient()
  return async (repository) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: pullRequestsKeys.signIn() }),
      queryClient.invalidateQueries({
        queryKey: pullRequestsKeys.repository(repository),
      }),
    ])
  }
}

/**
 * What the toolbar's Refresh reads again of the pull requests: `origin`,
 * and whether the app can call GitHub (a `gh auth login` made meanwhile).
 * Not GitHub's own data: this Refresh also runs after every local
 * operation and every file the watcher sees change, none of which changes
 * anything on GitHub, and each would spend the API's hourly allowance and
 * wait on the network. GitHub's data is read again when the window regains
 * focus, on the section's retry, and from the palette.
 */
export function usePullRequestsRefresh(): () => Promise<void> {
  const queryClient = useQueryClient()
  const repository = useActiveRepository()
  return async () => {
    if (repository === null) {
      return
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: pullRequestsKeys.signIn() }),
      queryClient.invalidateQueries({
        queryKey: pullRequestsKeys.origin(repository.path),
      }),
    ])
  }
}
