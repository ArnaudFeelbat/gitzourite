// The history module's public API: what the shell mounts, the diff viewer
// the pull requests show their files with, and the commit ids the branches
// point at.
export { historyModule } from "./module"
export { DiffViewer } from "./ui/components/diff-viewer"
export { useSelectCommit } from "./ui/hooks/use-select-commit"
export { parseCommitSha, type CommitSha } from "./domain/commit"
export type { FileDiff } from "./domain/file-diff"
