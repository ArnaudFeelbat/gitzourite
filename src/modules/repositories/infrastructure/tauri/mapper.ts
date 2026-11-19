import { parseBranchName } from "@/shared/domain"

import { parseRepositoryPath } from "../../domain/path"
import type { KnownRepository, Repository } from "../../domain/repository"
import type { Worktree } from "../../domain/worktree"
import {
  createWorkspace,
  type RepositoryWorkspace,
} from "../../domain/workspace"
import type { RepositoryDto, WorkspaceDto, WorktreeDto } from "./dto"

/** The repository Rust described, or null when its path is not absolute. */
export function repositoryFromDto(dto: RepositoryDto): Repository | null {
  const path = parseRepositoryPath(dto.path)
  return path === null ? null : { path, name: dto.name, head: dto.head }
}

/**
 * The work tree git listed, or null when its path is not absolute or its
 * branch's name is not one git accepts.
 */
export function worktreeFromDto(dto: WorktreeDto): Worktree | null {
  const path = parseRepositoryPath(dto.path)
  const branch = dto.branch === null ? null : parseBranchName(dto.branch)
  if (path === null || (dto.branch !== null && branch === null)) {
    return null
  }
  return { path, branch }
}

function knownRepositoriesFrom(
  dtos: WorkspaceDto["tabs"]
): readonly KnownRepository[] {
  return dtos.flatMap(({ path, name }) => {
    const parsed = parseRepositoryPath(path)
    return parsed === null ? [] : [{ path: parsed, name }]
  })
}

/**
 * The kept workspace. An entry whose path is not absolute is dropped, and
 * the workspace's rules (one tab per path, an open active tab, at most ten
 * recents) hold whatever the file said.
 */
export function workspaceFromDto(dto: WorkspaceDto): RepositoryWorkspace {
  return createWorkspace(
    knownRepositoriesFrom(dto.tabs),
    dto.activePath === null ? null : parseRepositoryPath(dto.activePath),
    knownRepositoriesFrom(dto.recents)
  )
}

export function workspaceToDto(workspace: RepositoryWorkspace): WorkspaceDto {
  return {
    version: 1,
    tabs: workspace.tabs.map(({ path, name }) => ({ path, name })),
    activePath: workspace.activePath,
    recents: workspace.recents.map(({ path, name }) => ({ path, name })),
  }
}
