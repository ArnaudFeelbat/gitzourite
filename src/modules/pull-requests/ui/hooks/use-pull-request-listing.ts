import type { UseQueryResult } from "@tanstack/react-query"

import type { RepositoryPath } from "@/modules/repositories"

import {
  gitHubOf,
  listingOf,
  type Answer,
  type PullRequestListing,
} from "./pull-request-listing"
import {
  useGitHubSignIn,
  useInvalidatePullRequests,
  useOpenPullRequests,
  useRepositoryOrigin,
} from "./use-pull-requests"

function answerOf<Value>(query: UseQueryResult<Value>): Answer<Value> {
  if (query.isPending) {
    return { status: "pending" }
  }
  return query.isError
    ? { status: "error", error: query.error }
    : { status: "success", data: query.data }
}

interface PullRequestListingControls {
  readonly listing: PullRequestListing
  /** Reads again what failed, and what depends on it. */
  readonly retry: () => void
}

/** What the sidebar and the palette show of `repository`'s pull requests. */
export function usePullRequestListing(
  repository: RepositoryPath | null
): PullRequestListingControls {
  const origin = useRepositoryOrigin(repository)
  const gitHub = gitHubOf(origin.data)
  const signIn = useGitHubSignIn(gitHub !== null)
  const signedIn = signIn.data?.kind === "signed-in"
  const open = useOpenPullRequests(repository, signedIn ? gitHub : null)
  const invalidate = useInvalidatePullRequests()
  return {
    listing: listingOf(answerOf(origin), answerOf(signIn), answerOf(open)),
    retry: () => {
      if (repository !== null) {
        void invalidate(repository)
      }
    },
  }
}
