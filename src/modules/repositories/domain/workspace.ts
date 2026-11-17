import type { RepositoryPath } from "./path"
import type { KnownRepository } from "./repository"

/** How many recent repositories the workspace remembers. */
export const RECENT_REPOSITORIES_LIMIT = 10

/**
 * The repositories open as tabs, the one shown, and those opened lately,
 * most recent first. Kept between launches.
 */
export interface RepositoryWorkspace {
  readonly tabs: readonly KnownRepository[]
  /** One of `tabs`, or null exactly when no tab is open. */
  readonly activePath: RepositoryPath | null
  readonly recents: readonly KnownRepository[]
}

export const EMPTY_WORKSPACE: RepositoryWorkspace = {
  tabs: [],
  activePath: null,
  recents: [],
}

/**
 * A workspace that holds its rules whatever it was built from (a stored
 * file may be stale or hand-edited): one tab per path, an active tab that
 * is open, recents without duplicates and within the limit.
 */
export function createWorkspace(
  tabs: readonly KnownRepository[],
  activePath: RepositoryPath | null,
  recents: readonly KnownRepository[]
): RepositoryWorkspace {
  const uniqueTabs = withoutDuplicates(tabs)
  const activeIsOpen = uniqueTabs.some((tab) => tab.path === activePath)
  return {
    tabs: uniqueTabs,
    activePath: activeIsOpen ? activePath : (uniqueTabs[0]?.path ?? null),
    recents: withoutDuplicates(recents).slice(0, RECENT_REPOSITORIES_LIMIT),
  }
}

function withoutDuplicates(
  repositories: readonly KnownRepository[]
): readonly KnownRepository[] {
  const seen = new Set<RepositoryPath>()
  return repositories.filter(({ path }) => {
    if (seen.has(path)) {
      return false
    }
    seen.add(path)
    return true
  })
}

/** The tab shown, if any. */
export function activeTab(
  workspace: RepositoryWorkspace
): KnownRepository | null {
  return workspace.tabs.find((tab) => tab.path === workspace.activePath) ?? null
}

/**
 * Opens `repository` in a new tab at the end, or focuses its tab when it is
 * already open, and records it as the most recent.
 */
export function openInWorkspace(
  workspace: RepositoryWorkspace,
  repository: KnownRepository
): RepositoryWorkspace {
  const isOpen = workspace.tabs.some((tab) => tab.path === repository.path)
  return {
    tabs: isOpen ? workspace.tabs : [...workspace.tabs, repository],
    activePath: repository.path,
    recents: recordRecent(workspace.recents, repository),
  }
}

/** Shows the tab of `path`; a path with no tab changes nothing. */
export function focusInWorkspace(
  workspace: RepositoryWorkspace,
  path: RepositoryPath
): RepositoryWorkspace {
  const isOpen = workspace.tabs.some((tab) => tab.path === path)
  return isOpen ? { ...workspace, activePath: path } : workspace
}

/**
 * Closes the tab of `path`. Closing the active tab shows its neighbour: the
 * one to its right, else the one to its left, as a browser does.
 */
export function closeInWorkspace(
  workspace: RepositoryWorkspace,
  path: RepositoryPath
): RepositoryWorkspace {
  const index = workspace.tabs.findIndex((tab) => tab.path === path)
  if (index === -1) {
    return workspace
  }
  const tabs = workspace.tabs.filter((tab) => tab.path !== path)
  if (workspace.activePath !== path) {
    return { ...workspace, tabs }
  }
  const neighbour = tabs[index] ?? tabs[index - 1] ?? null
  return { ...workspace, tabs, activePath: neighbour?.path ?? null }
}

/** Forgets `path` among the recents, such as a folder that is gone. */
export function forgetRecent(
  workspace: RepositoryWorkspace,
  path: RepositoryPath
): RepositoryWorkspace {
  return {
    ...workspace,
    recents: workspace.recents.filter((recent) => recent.path !== path),
  }
}

/** `repository` first, once, and the oldest beyond the limit dropped. */
export function recordRecent(
  recents: readonly KnownRepository[],
  repository: KnownRepository
): readonly KnownRepository[] {
  return [
    repository,
    ...recents.filter((recent) => recent.path !== repository.path),
  ].slice(0, RECENT_REPOSITORIES_LIMIT)
}
