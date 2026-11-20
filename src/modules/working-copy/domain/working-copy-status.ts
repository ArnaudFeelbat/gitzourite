/** What happened to a file of the working copy, on one side of the index. */
export type ChangeStatus =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  /** A file became a symlink or a submodule, or the other way round. */
  | "type-changed"
  /** A file git does not track yet; only ever unstaged. */
  | "untracked"

/** A file with changes on one side of the index. */
export interface FileChange {
  readonly status: ChangeStatus
  readonly path: string
  /** The path before a rename or a copy, only for one. */
  readonly oldPath: string | null
}

/** Who added, deleted or modified an unmerged file. */
export type ConflictKind =
  | "both-deleted"
  | "added-by-us"
  | "deleted-by-them"
  | "added-by-them"
  | "deleted-by-us"
  | "both-added"
  | "both-modified"

/** A file a merge, a cherry-pick or a rebase left unmerged. */
export interface ConflictedFile {
  readonly path: string
  readonly kind: ConflictKind
}

/**
 * The working copy's changes, each list by path. A file partly staged is
 * in both `staged` and `unstaged`; an unmerged file is only in
 * `conflicted`, which the integration resolves.
 */
export interface WorkingCopyStatus {
  readonly staged: readonly FileChange[]
  readonly unstaged: readonly FileChange[]
  readonly conflicted: readonly ConflictedFile[]
}

/** Which list of the staging area a change is in. */
export type StagingArea = "staged" | "unstaged"

/** How many files have changes, each counted once whatever its sides. */
export function changedFileCount(status: WorkingCopyStatus): number {
  return new Set([
    ...status.staged.map(({ path }) => path),
    ...status.unstaged.map(({ path }) => path),
    ...status.conflicted.map(({ path }) => path),
  ]).size
}

/** How many files git does not track yet: discarding deletes them. */
export function untrackedFileCount(status: WorkingCopyStatus): number {
  return status.unstaged.filter(({ status }) => status === "untracked").length
}

export function isClean(status: WorkingCopyStatus): boolean {
  return changedFileCount(status) === 0
}

/** Which side of the working copy a file's diff is read from. */
export type DiffSide = "staged" | "unstaged" | "untracked"

/** The file of the working copy whose diff is asked for. */
export interface WorkingDiffRequest {
  readonly path: string
  /** For a staged rename or copy, so git pairs the two paths. */
  readonly oldPath: string | null
  readonly side: DiffSide
}

/** The diff that shows `change`, from the `area` it is listed in. */
export function diffRequestOf(
  change: FileChange,
  area: StagingArea
): WorkingDiffRequest {
  return {
    path: change.path,
    oldPath: change.oldPath,
    side:
      area === "staged"
        ? "staged"
        : change.status === "untracked"
          ? "untracked"
          : "unstaged",
  }
}

/** The change of `path` listed in `area`, if there is one. */
export function changeIn(
  status: WorkingCopyStatus,
  area: StagingArea,
  path: string
): FileChange | null {
  return status[area].find((change) => change.path === path) ?? null
}
