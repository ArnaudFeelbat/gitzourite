import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import type { RepositoryPath } from "@/modules/repositories"
import type { GatewayError } from "@/shared/application"
import type { Result } from "@/shared/domain"

import type { GitHubSignIn, TokenRefusal } from "../../domain/credentials"
import { gitHubOf } from "./pull-request-listing"
import { pullRequestsKeys } from "./query-keys"
import { useGitHubSignIn, useRepositoryOrigin } from "./use-pull-requests"

/**
 * Whether the app can call GitHub, and through what, for `repository`;
 * null while its `origin` is unknown or not on GitHub, where the question
 * does not arise.
 */
export function useGitHubAccountOf(
  repository: RepositoryPath | null
): GitHubSignIn | null {
  const origin = useRepositoryOrigin(repository)
  const onGitHub = gitHubOf(origin.data) !== null
  const signIn = useGitHubSignIn(onGitHub)
  return onGitHub ? (signIn.data ?? null) : null
}

/**
 * A token changes what every repository's reads can see: the sign-in, and
 * every pull request read with the token before.
 */
function useInvalidateAccount(): () => Promise<void> {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({ queryKey: pullRequestsKeys.all() })
}

/**
 * Keeps the token typed in the Keychain. The token is not the mutation's
 * variables, which TanStack Query keeps in its cache: `mutate()` takes
 * nothing and sends `token`, the field's value at that render, and the
 * mutation is dropped as soon as nothing observes it.
 */
export function useSaveGitHubToken(
  token: string
): UseMutationResult<Result<null, TokenRefusal>, GatewayError, void> {
  const { pullRequests } = useContainer()
  const invalidate = useInvalidateAccount()
  return useMutation({
    mutationFn: () => pullRequests.account.save(token),
    gcTime: 0,
    onSuccess: async (outcome) => {
      if (outcome.ok) {
        await invalidate()
      }
    },
  })
}

/** Forgets the token kept in the Keychain; a `gh` login stays. */
export function useForgetGitHubToken(): UseMutationResult<
  void,
  GatewayError,
  void
> {
  const { pullRequests } = useContainer()
  const invalidate = useInvalidateAccount()
  return useMutation({
    mutationFn: () => pullRequests.account.forget(),
    onSuccess: invalidate,
  })
}
