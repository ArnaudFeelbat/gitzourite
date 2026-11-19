import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import type { GatewayError } from "@/shared/application"
import type { Result } from "@/shared/domain"

import type {
  AllowedMergeMethods,
  MergedPullRequest,
  MergeRefusal,
  MergeRequest,
} from "../../domain/merge"
import { pullRequestsKeys } from "./query-keys"
import type { PullRequestTarget } from "./use-pull-requests"

/** Which methods the repository allows; waits while `target` is null. */
export function useAllowedMergeMethods(
  target: PullRequestTarget | null
): UseQueryResult<AllowedMergeMethods> {
  const { pullRequests } = useContainer()
  return useQuery({
    queryKey: pullRequestsKeys.mergeMethods(target?.repository ?? null),
    queryFn:
      target === null
        ? skipToken
        : () => pullRequests.merger.allowedMethods(target.gitHub),
  })
}

/** A merge as sent: which pull request, and how. */
export interface MergeOrder {
  readonly target: PullRequestTarget
  readonly request: MergeRequest
}

type MergeOutcome = Result<MergedPullRequest, MergeRefusal>

/**
 * Merges a pull request on GitHub, then reads again what the merge or its
 * refusal changed. A merge on GitHub changes nothing of the local
 * repository until a fetch brings it, so the graph and the branches are
 * left as they are.
 */
export function useMergePullRequest(): UseMutationResult<
  MergeOutcome,
  GatewayError,
  MergeOrder
> {
  const { pullRequests } = useContainer()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ target, request }: MergeOrder) =>
      pullRequests.merger.merge(target.gitHub, request),
    onSuccess: async (outcome, { target: { repository, number } }) => {
      if (outcome.ok) {
        // It leaves the open list; its page now says it is merged.
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: pullRequestsKeys.open(repository),
          }),
          queryClient.invalidateQueries({
            queryKey: pullRequestsKeys.pullRequest(repository, number),
          }),
        ])
        return
      }
      // A refusal says the page is out of date: whether it can be merged,
      // its head, or the repository's settings.
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: pullRequestsKeys.detail(repository, number),
        }),
        outcome.error.kind === "method-not-allowed"
          ? queryClient.invalidateQueries({
              queryKey: pullRequestsKeys.mergeMethods(repository),
            })
          : Promise.resolve(),
      ])
    },
  })
}

/**
 * Reads everything of one pull request again: its commits, files and
 * checks with its detail, after its branch moved under a merge.
 */
export function useReloadPullRequest(): (
  target: PullRequestTarget
) => Promise<void> {
  const queryClient = useQueryClient()
  return ({ repository, number }) =>
    queryClient.invalidateQueries({
      queryKey: pullRequestsKeys.pullRequest(repository, number),
    })
}
