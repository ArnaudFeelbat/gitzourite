import type { CommitSha, Signature } from "./commit"

export type FileStatus =
  "added" | "modified" | "deleted" | "renamed" | "copied" | "type-changed"

/** A file a commit changed, against its first parent. */
export interface ChangedFile {
  readonly status: FileStatus
  readonly path: string
  /** Where a renamed or copied file came from; null otherwise. */
  readonly oldPath: string | null
  /** Lines added and deleted; null for a binary file. */
  readonly additions: number | null
  readonly deletions: number | null
}

export interface CommitDetail {
  readonly sha: CommitSha
  readonly parents: readonly CommitSha[]
  readonly author: Signature
  readonly committer: Signature
  /** The whole message, summary and body. */
  readonly message: string
  readonly files: readonly ChangedFile[]
}

/** The lines a commit added and deleted, binary files left out. */
export function lineTotals(files: readonly ChangedFile[]): {
  readonly additions: number
  readonly deletions: number
} {
  return files.reduce(
    (totals, file) => ({
      additions: totals.additions + (file.additions ?? 0),
      deletions: totals.deletions + (file.deletions ?? 0),
    }),
    { additions: 0, deletions: 0 }
  )
}
