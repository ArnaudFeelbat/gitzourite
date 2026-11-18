import type { CommitSha } from "./commit"

export type DiffLineKind = "context" | "addition" | "deletion"

export interface DiffLine {
  readonly kind: DiffLineKind
  /** Without git's leading marker. */
  readonly content: string
  /** Null on the side the line is not on. */
  readonly oldNumber: number | null
  readonly newNumber: number | null
  /** The file ends on this line without a newline. */
  readonly noNewline: boolean
}

export interface DiffHunk {
  /** Git's "@@ -1,3 +1,4 @@ context" line. */
  readonly header: string
  readonly lines: readonly DiffLine[]
}

/** A file's change in one commit, against its first parent. */
export type FileDiff =
  | { readonly kind: "binary" }
  | {
      readonly kind: "text"
      /** None for a change with no line in it: a pure rename, an empty file. */
      readonly hunks: readonly DiffHunk[]
      /** The diff was cut short so a huge file cannot freeze the window. */
      readonly truncated: boolean
    }

/** Which file of which commit to diff. */
export interface DiffRequest {
  readonly sha: CommitSha
  readonly path: string
  /** For a renamed or copied file, so git pairs the two paths. */
  readonly oldPath: string | null
}

/** A row of the unified view: a hunk's header, or one of its lines. */
export type DiffRow =
  | { readonly kind: "hunk"; readonly header: string }
  | { readonly kind: "line"; readonly line: DiffLine }

/** The hunks flattened into rows, for a virtualized list. */
export function diffRows(hunks: readonly DiffHunk[]): readonly DiffRow[] {
  return hunks.flatMap((hunk): DiffRow[] => [
    { kind: "hunk", header: hunk.header },
    ...hunk.lines.map((line): DiffRow => ({ kind: "line", line })),
  ])
}
