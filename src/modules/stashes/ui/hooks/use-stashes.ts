import {
  skipToken,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import type {
  ChangedFile,
  CommitSha,
  DiffRequest,
  FileDiff,
} from "@/modules/history"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"

import type { Stash } from "../../domain/stash"
import { stashesKeys } from "./query-keys"

/** The stashes of `repository`, newest first; waits while it is null. */
export function useStashList(
  repository: RepositoryPath | null
): UseQueryResult<readonly Stash[]> {
  const { stashes } = useContainer()
  return useQuery({
    queryKey: stashesKeys.list(repository),
    queryFn:
      repository === null ? skipToken : () => stashes.catalog.list(repository),
  })
}

/** The files a stash holds, which never change: a stash is a commit. */
export function useStashFiles(
  repository: RepositoryPath,
  sha: CommitSha
): UseQueryResult<readonly ChangedFile[]> {
  const { stashes } = useContainer()
  return useQuery({
    queryKey: stashesKeys.files(repository, sha),
    queryFn: () => stashes.catalog.files(repository, sha),
    staleTime: Infinity,
  })
}

/** One file's diff in a stash, which never changes either. */
export function useStashDiff(
  repository: RepositoryPath,
  request: DiffRequest
): UseQueryResult<FileDiff> {
  const { stashes } = useContainer()
  return useQuery({
    queryKey: stashesKeys.diff(repository, request),
    queryFn: () => stashes.catalog.fileDiff(repository, request),
    staleTime: Infinity,
  })
}

/**
 * What the toolbar's Refresh, and every operation's reload, reads again
 * here: the shown repository's stash list. A stash's files never change.
 */
export function useStashesRefresh(): () => Promise<void> {
  const queryClient = useQueryClient()
  const repository = useActiveRepository()
  return () =>
    repository === null
      ? Promise.resolve()
      : queryClient.invalidateQueries({
          queryKey: stashesKeys.list(repository.path),
        })
}
