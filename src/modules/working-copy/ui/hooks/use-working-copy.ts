import {
  skipToken,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import type { FileDiff } from "@/modules/history"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"

import type { LastCommit } from "../../domain/commit"
import {
  changedFileCount,
  type WorkingCopyStatus,
  type WorkingDiffRequest,
} from "../../domain/working-copy-status"
import { workingCopyKeys } from "./query-keys"

/**
 * The working copy of `repository`; waits while it is null. Read again
 * when the window regains focus, as files change behind the app's back.
 */
export function useWorkingCopyStatus(
  repository: RepositoryPath | null
): UseQueryResult<WorkingCopyStatus> {
  const { workingCopy } = useContainer()
  return useQuery({
    queryKey: workingCopyKeys.status(repository),
    queryFn:
      repository === null
        ? skipToken
        : () => workingCopy.workingCopy.status(repository),
  })
}

/**
 * How many files the working copy of `repository` changes, unmerged ones
 * included; null while it is unread.
 */
export function useChangedFileCount(
  repository: RepositoryPath | null
): number | null {
  const status = useWorkingCopyStatus(repository)
  return status.data === undefined ? null : changedFileCount(status.data)
}

/** HEAD's commit, or null on a branch with no commit yet. */
export function useLastCommit(
  repository: RepositoryPath
): UseQueryResult<LastCommit | null> {
  const { workingCopy } = useContainer()
  return useQuery({
    queryKey: workingCopyKeys.lastCommit(repository),
    queryFn: () => workingCopy.committer.lastCommit(repository),
  })
}

/** A working-copy file's diff, which changes as the file does. */
export function useWorkingDiff(
  repository: RepositoryPath,
  request: WorkingDiffRequest
): UseQueryResult<FileDiff> {
  const { workingCopy } = useContainer()
  return useQuery({
    queryKey: workingCopyKeys.diff(repository, request),
    queryFn: () => workingCopy.workingCopy.diff(repository, request),
  })
}

/** Reads everything of `repository`'s working copy again. */
export function useInvalidateWorkingCopy(): (
  repository: RepositoryPath
) => Promise<void> {
  const queryClient = useQueryClient()
  return (repository) =>
    queryClient.invalidateQueries({
      queryKey: workingCopyKeys.repository(repository),
    })
}

/** What the toolbar's Refresh reads again here: the shown working copy. */
export function useWorkingCopyRefresh(): () => Promise<void> {
  const repository = useActiveRepository()
  const invalidate = useInvalidateWorkingCopy()
  return () =>
    repository === null ? Promise.resolve() : invalidate(repository.path)
}
