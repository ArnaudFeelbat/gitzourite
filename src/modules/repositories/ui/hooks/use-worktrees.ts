import { skipToken, useQuery, type UseQueryResult } from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"

import type { RepositoryPath } from "../../domain/path"
import type { Worktree } from "../../domain/worktree"
import { repositoriesKeys } from "./query-keys"

/** The work trees of the repository at `path`; none while it is null. */
export function useWorktrees(
  path: RepositoryPath | null
): UseQueryResult<readonly Worktree[]> {
  const { repositories } = useContainer()
  return useQuery({
    queryKey: repositoriesKeys.worktrees(path),
    queryFn:
      path === null ? skipToken : () => repositories.worktrees.list(path),
  })
}
