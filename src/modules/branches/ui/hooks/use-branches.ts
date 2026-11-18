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

import type { BranchList } from "../../domain/branch"
import { branchesKeys } from "./query-keys"

/** The branches of `repository`; waits while it is null. */
export function useBranchList(
  repository: RepositoryPath | null
): UseQueryResult<BranchList> {
  const { branches } = useContainer()
  return useQuery({
    queryKey: branchesKeys.list(repository),
    queryFn:
      repository === null ? skipToken : () => branches.catalog.list(repository),
  })
}

/** What the toolbar's Refresh reads again here: the shown repository's branches. */
export function useBranchesRefresh(): () => Promise<void> {
  const queryClient = useQueryClient()
  const repository = useActiveRepository()
  return () =>
    repository === null
      ? Promise.resolve()
      : queryClient.invalidateQueries({
          queryKey: branchesKeys.list(repository.path),
        })
}
