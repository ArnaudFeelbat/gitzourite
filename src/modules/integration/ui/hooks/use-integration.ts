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
import type { Result } from "@/shared/domain"

import type { MergePreview, MergeSource } from "../../domain/merge"
import type { OperationStatus } from "../../domain/operation"
import type { RewriteTarget, RewriteRefusal } from "../../domain/rewriting"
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
 * The message of `commit` when it may be reworded now, or why not; read
 * afresh each time a dialog asks for it.
 */
export function useRewriteTarget(
  repository: RepositoryPath,
  commit: CommitSha
): UseQueryResult<Result<RewriteTarget, RewriteRefusal>> {
  const { integration } = useContainer()
  return useQuery({
    queryKey: integrationKeys.rewriteTarget(repository, commit),
    queryFn: () =>
      integration.historyRewriter.rewriteTarget(repository, commit),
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
