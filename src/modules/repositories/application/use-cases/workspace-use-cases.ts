import { succeed, type Result } from "@/shared/domain"

import { folderOfRepository, type FolderPath } from "../../domain/path"
import {
  knownRepositoryOf,
  type KnownRepository,
  type Repository,
} from "../../domain/repository"
import type { WorktreeRequest } from "../../domain/worktree"
import {
  closeInWorkspace,
  openInWorkspace,
  type RepositoryWorkspace,
} from "../../domain/workspace"
import type {
  CloneFailure,
  CloneRequest,
  OpenFailure,
  RepositoryLocator,
} from "../ports/repository-locator"
import type { WorkspaceStore } from "../ports/workspace-store"
import type { WorktreeFailure, Worktrees } from "../ports/worktrees"

export interface WorkspacePorts {
  readonly locator: RepositoryLocator
  readonly store: WorkspaceStore
}

/** A repository just opened, and the workspace that now shows it. */
export interface Opened {
  readonly repository: Repository
  readonly workspace: RepositoryWorkspace
}

/** The workspace of the last launch, and the tabs that could not come back. */
export interface Restored {
  readonly workspace: RepositoryWorkspace
  /** The open tabs' repositories, as they are now. */
  readonly repositories: readonly Repository[]
  /** Tabs whose folder is gone or no longer a repository. */
  readonly dropped: readonly KnownRepository[]
}

async function show(
  { store }: WorkspacePorts,
  workspace: RepositoryWorkspace,
  repository: Repository
): Promise<Opened> {
  const next = openInWorkspace(workspace, knownRepositoryOf(repository))
  await store.save(next)
  return { repository, workspace: next }
}

/**
 * Opens the repository that holds `folder` in a tab (or shows its tab), and
 * keeps the workspace.
 */
export async function openRepository(
  ports: WorkspacePorts,
  workspace: RepositoryWorkspace,
  folder: FolderPath
): Promise<Result<Opened, OpenFailure>> {
  const inspected = await ports.locator.inspect(folder)
  return inspected.ok
    ? succeed(await show(ports, workspace, inspected.value))
    : inspected
}

/** Clones a repository, then opens the clone in a tab. */
export async function cloneRepository(
  ports: WorkspacePorts,
  workspace: RepositoryWorkspace,
  request: CloneRequest
): Promise<Result<Opened, CloneFailure>> {
  const cloned = await ports.locator.clone(request)
  return cloned.ok
    ? succeed(await show(ports, workspace, cloned.value))
    : cloned
}

/**
 * Adds a work tree linked to a repository, then opens it in a tab, as
 * opening its folder would.
 */
export async function createWorktree(
  ports: WorkspacePorts,
  worktrees: Worktrees,
  workspace: RepositoryWorkspace,
  request: WorktreeRequest
): Promise<Result<Opened, WorktreeFailure>> {
  const added = await worktrees.add(request)
  return added.ok ? succeed(await show(ports, workspace, added.value)) : added
}

/**
 * The workspace kept at the last launch, without the tabs whose repository
 * is gone since. The workspace is kept again only when one was dropped.
 */
export async function restoreWorkspace(
  ports: WorkspacePorts
): Promise<Restored> {
  const kept = await ports.store.load()
  const inspected = await Promise.all(
    kept.tabs.map(async (tab) => ({
      tab,
      outcome: await inspectKnown(ports.locator, tab),
    }))
  )
  const dropped = inspected.flatMap(({ tab, outcome }) =>
    outcome.ok ? [] : [tab]
  )
  const repositories = inspected.flatMap(({ outcome }) =>
    outcome.ok ? [outcome.value] : []
  )
  const workspace = dropped.reduce(
    (current, tab) => closeInWorkspace(current, tab.path),
    kept
  )
  if (dropped.length > 0) {
    await ports.store.save(workspace)
  }
  return { workspace, repositories, dropped }
}

/** A remembered repository, as it is now. */
export function inspectKnown(
  locator: RepositoryLocator,
  repository: KnownRepository
): Promise<Result<Repository, OpenFailure>> {
  return locator.inspect(folderOfRepository(repository.path))
}
