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

import type { Tag } from "../../domain/tag"
import { tagsKeys } from "./query-keys"

/** The local tags of `repository`; waits while it is null. */
export function useTagList(
  repository: RepositoryPath | null
): UseQueryResult<readonly Tag[]> {
  const { tags } = useContainer()
  return useQuery({
    queryKey: tagsKeys.list(repository),
    queryFn:
      repository === null ? skipToken : () => tags.catalog.list(repository),
  })
}

/** What the toolbar's Refresh reads again here: the shown repository's tags. */
export function useTagsRefresh(): () => Promise<void> {
  const queryClient = useQueryClient()
  const repository = useActiveRepository()
  return () =>
    repository === null
      ? Promise.resolve()
      : queryClient.invalidateQueries({
          queryKey: tagsKeys.list(repository.path),
        })
}
