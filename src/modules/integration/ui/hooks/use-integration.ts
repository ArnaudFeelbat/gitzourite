import {
  skipToken,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"

import type { MergePreview, MergeSource } from "../../domain/merge"
import type { OperationStatus } from "../../domain/operation"
import { integrationKeys } from "./query-keys"

/** The operation stopped in progress in `repository`; waits while it is null. */
export function useOperationStatus(
  repository: RepositoryPath | null
): UseQueryResult<OperationStatus> {
  const { integration } = useContainer()
  return useQuery({
    queryKey: integrationKeys.status(repository),
    queryFn:
      repository === null
        ? skipToken
        : () => integration.resolver.status(repository),
  })
}

/** What merging `source` would bring in; waits while either is null. */
export function useMergePreview(
  repository: RepositoryPath | null,
  source: MergeSource | null
): UseQueryResult<MergePreview> {
  const { integration } = useContainer()
  return useQuery({
    queryKey: integrationKeys.preview(repository, source),
    queryFn:
      repository === null || source === null
        ? skipToken
        : () => integration.merger.preview(repository, source),
  })
}

/**
 * What the toolbar's Refresh reads again here: the operation in progress
 * and the merge previews of the repository shown.
 */
export function useIntegrationRefresh(): () => Promise<void> {
  const queryClient = useQueryClient()
  const repository = useActiveRepository()
  return () =>
    repository === null
      ? Promise.resolve()
      : queryClient.invalidateQueries({
          queryKey: integrationKeys.of(repository.path),
        })
}
