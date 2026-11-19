import type { CommitSha, FileDiff } from "@/modules/history"

/** A commit of a pull request, oldest first in its list. */
export interface PullRequestCommit {
  readonly sha: CommitSha
  /** The message's first line. */
  readonly summary: string
  /** The name git recorded, which may match no GitHub account. */
  readonly authorName: string
  readonly date: Date
}

/** How a pull request changes a file, against its target. */
export type PullRequestFileStatus =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  /** Its type or mode changed: a file became a symlink, or executable. */
  | "type-changed"
  | "unchanged"

/** A file a pull request changes, with its diff. */
export interface PullRequestFile {
  readonly path: string
  /** The path before a rename or a copy; null otherwise. */
  readonly previousPath: string | null
  readonly status: PullRequestFileStatus
  readonly additions: number
  readonly deletions: number
  readonly diff: FileDiff
}

/** The first line of a commit message. */
export function summaryOf(message: string): string {
  const end = message.indexOf("\n")
  return end === -1 ? message : message.slice(0, end)
}
