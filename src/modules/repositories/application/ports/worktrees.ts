import type { Result } from "@/shared/domain"

import type { RepositoryPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"
import type {
  Worktree,
  WorktreeRemoval,
  WorktreeRequest,
} from "../../domain/worktree"

/**
 * Why a work tree could not be added, as the dialog explains it; git's own
 * words come as `details`. `branch-checked-out`: the branch is checked out
 * in another work tree. `start-missing`: the branch or the commit is gone
 * since the menu showed it.
 */
export interface WorktreeFailure {
  readonly kind:
    | "destination-exists"
    | "branch-checked-out"
    | "branch-exists"
    | "invalid-branch-name"
    | "start-missing"
  readonly details: string | null
}

/**
 * Why a linked work tree was not removed, as the confirmation explains it;
 * git's own words come as `details`. `dirty`: it has modified or untracked
 * files, which only a forced removal drops.
 */
export interface RemoveWorktreeFailure {
  readonly kind: "dirty"
  readonly details: string | null
}

/**
 * The work trees of a repository: which branch each one holds, new ones
 * linked to it, and their removal. Fails by rejecting with a GatewayError
 * for anything else.
 */
export interface Worktrees {
  /** Every work tree of the repository, its main one first. */
  list(repository: RepositoryPath): Promise<readonly Worktree[]>
  /** Adds a work tree, and answers it as a repository to open. */
  add(request: WorktreeRequest): Promise<Result<Repository, WorktreeFailure>>
  /**
   * Removes a linked work tree: its folder goes, its branch stays. Without
   * `force`, one with modified or untracked files is refused as `dirty`.
   * With `force`, it goes whatever it holds or whatever locks it, and
   * even when its folder is already gone. The main work tree rejects, and
   * a path that is no linked work tree of the repository rejects as
   * `not-found`, forced or not: nothing else is ever deleted.
   */
  remove(request: WorktreeRemoval): Promise<Result<null, RemoveWorktreeFailure>>
}
