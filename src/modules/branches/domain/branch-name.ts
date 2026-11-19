import type { BranchName } from "@/shared/domain"

// The rules of a branch name are shared/: the repositories module names a
// branch too, for a new worktree. The branches module keeps reading them
// from here, with what only it decides about a branch.
export {
  branchNameProblem,
  parseBranchName,
  type BranchName,
  type BranchNameProblem,
} from "@/shared/domain"

/** Branches git and the hosts treat as the shared line: never force-pushed. */
const PROTECTED_BRANCHES: readonly string[] = ["main", "master"]

export function isProtectedBranch(name: BranchName): boolean {
  return PROTECTED_BRANCHES.includes(name)
}
