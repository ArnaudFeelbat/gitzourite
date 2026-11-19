import {
  skipToken,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query"

import { useContainer } from "@/composition/container-context"
import type { Result } from "@/shared/domain"

import type { OpenFailure } from "../../application/ports/repository-locator"
import { inspectKnown } from "../../application/use-cases/workspace-use-cases"
import type { KnownRepository, Repository } from "../../domain/repository"
import { activeTab } from "../../domain/workspace"
import { repositoriesKeys } from "./query-keys"
import { useWorkspace } from "./use-workspace"

/**
 * An open repository as git describes it now. Read again when the window
 * regains focus, since HEAD moves behind the app's back; a repository that
 * is gone since answers `not-a-repository`.
 */
export function useRepository(
  known: KnownRepository | null
): UseQueryResult<Result<Repository, OpenFailure>> {
  const { repositories } = useContainer()
  return useQuery({
    queryKey: repositoriesKeys.repository(known?.path ?? null),
    queryFn:
      known === null
        ? skipToken
        : () => inspectKnown(repositories.locator, known),
  })
}

/** The tab shown, as the workspace remembers it, or null. */
export function useActiveTab(): KnownRepository | null {
  const workspace = useWorkspace()
  return workspace.data === undefined ? null : activeTab(workspace.data)
}

/** The repositories open as tabs, shown or not, in the tabs' order. */
export function useOpenRepositories(): readonly KnownRepository[] {
  return useWorkspace().data?.tabs ?? []
}

/**
 * The repository of the tab shown, or null while none is open, it is being
 * read, or it is gone. Every module that works on "the" repository starts
 * here.
 */
export function useActiveRepository(): Repository | null {
  const repository = useRepository(useActiveTab())
  return repository.data?.ok === true ? repository.data.value : null
}

/**
 * What the toolbar's Refresh reads again here: the shown repository's HEAD,
 * and its work trees, which a branch renamed or deleted changes.
 */
export function useRepositoryRefresh(): () => Promise<void> {
  const queryClient = useQueryClient()
  const activeTab = useActiveTab()
  return async () => {
    if (activeTab === null) {
      return
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: repositoriesKeys.repository(activeTab.path),
      }),
      queryClient.invalidateQueries({
        queryKey: repositoriesKeys.worktrees(activeTab.path),
      }),
    ])
  }
}
