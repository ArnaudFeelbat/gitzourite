// The branches module's public API: what the shell mounts, the toolbar's
// Push, Branch and Fetch, and the branch names the integration merges and
// pulls.
export { branchesModule } from "./module"
export { BranchToolbarActions } from "./ui/components/branch-toolbar-actions"
export { parseBranchName, type BranchName } from "./domain/branch-name"
