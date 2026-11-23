import type { BranchName } from "@/shared/domain"

import type { FolderPath, RepositoryPath } from "./path"

/** A work tree of a repository: its main one, or one linked to it. */
export interface Worktree {
  readonly path: RepositoryPath
  /** The local branch checked out there; null when HEAD is detached there. */
  readonly branch: BranchName | null
}

/** What a new work tree checks out. `commit` is a full id. */
export type WorktreeStart =
  | { readonly kind: "detached"; readonly commit: string }
  | { readonly kind: "branch"; readonly branch: BranchName }
  | {
      readonly kind: "new-branch"
      readonly branch: BranchName
      readonly commit: string
    }

export interface WorktreeRequest {
  /** The repository the new work tree is linked to. */
  readonly repository: RepositoryPath
  /** Absolute, not existing yet or an empty folder. */
  readonly destination: FolderPath
  readonly start: WorktreeStart
}

export interface WorktreeRemoval {
  /** The repository the work tree is linked to. */
  readonly repository: RepositoryPath
  /** The root of the linked work tree to remove. */
  readonly worktree: RepositoryPath
  /** Removes it even with modified or untracked files, which are lost. */
  readonly force: boolean
}

/**
 * The work tree where `branch` is checked out, or null when it is
 * checked out nowhere: git checks a branch out in one work tree at most.
 */
export function worktreeHolding(
  worktrees: readonly Worktree[],
  branch: string
): Worktree | null {
  return worktrees.find((worktree) => worktree.branch === branch) ?? null
}

// Characters a folder name had better not hold, though macOS allows some:
// a separator, what Finder shows as one, and blanks a shell would split on.
const UNSAFE_IN_FOLDER_NAME = /[/\\:\s]+/g
const LEADING_DOTS_AND_DASHES = /^[.-]+/
const TRAILING_DASHES = /-+$/
/** What a new work tree's folder is called when its label leaves nothing. */
const FALLBACK_FOLDER_NAME = "worktree"

/**
 * The folder name a new work tree is offered, beside its repository: the
 * repository's name, then what it checks out (a branch's name, or a short
 * sha). `canopee` and `feat/export pdf` give `canopee-feat-export-pdf`.
 * One segment, never hidden, never empty.
 */
export function suggestedWorktreeFolderName(
  repositoryName: string,
  label: string
): string {
  const name = `${repositoryName}-${label}`
    .replace(UNSAFE_IN_FOLDER_NAME, "-")
    .replace(LEADING_DOTS_AND_DASHES, "")
    .replace(TRAILING_DASHES, "")
  return name === "" ? FALLBACK_FOLDER_NAME : name
}
