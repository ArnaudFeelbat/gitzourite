// The history module's public API: what the shell mounts, the diff viewer
// the pull requests and the working copy show their files with, the diff
// as Rust sends it, the commit ids the branches point at, and how a screen
// shown in the graph's place clears its selection on closing.
export { historyModule } from "./module"
export { DiffViewer } from "./ui/components/diff-viewer"
export { focusGraphState } from "./ui/hooks/graph-focus"
export { withoutSelection } from "./ui/hooks/history-search"
export { useFocusGraph, useSelectCommit } from "./ui/hooks/use-select-commit"
export { useSelectPinnedRow } from "./ui/hooks/use-select-pinned-row"
export { parseCommitSha, shortSha, type CommitSha } from "./domain/commit"
export type { FileDiff } from "./domain/file-diff"
export { fileDiffDto } from "./infrastructure/tauri/dto"
export { fileDiffFromDto } from "./infrastructure/tauri/mapper"
