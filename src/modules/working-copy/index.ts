// The working-copy module's public API: what the shell mounts, the kinds
// of unmerged files the integration resolves, and the id of the work in
// progress's row, whose panel shows them.
export { workingCopyModule } from "./module"
export { WIP_ROW } from "./ui/hooks/use-wip-row"
export type { ConflictKind } from "./domain/working-copy-status"
