import type { FileDiff } from "@/modules/history"

import type { PullRequestFileStatus } from "./changes"

type DiffHunk = Extract<FileDiff, { readonly kind: "text" }>["hunks"][number]
type DiffLine = DiffHunk["lines"][number]

/** What GitHub sends about one file's change. */
export interface PatchedFile {
  readonly status: PullRequestFileStatus
  /** The unified hunks, without the `diff --git` header; absent at times. */
  readonly patch: string | null
  readonly additions: number
  readonly deletions: number
}

// `@@ -12,7 +12,9 @@ function name`: a count left out means one line.
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/
const NO_NEWLINE_MARKER = "\\"

/** A hunk being read, with how many lines of each side it still expects. */
interface OpenHunk {
  readonly header: string
  readonly lines: DiffLine[]
  oldNumber: number
  newNumber: number
  oldLeft: number
  newLeft: number
}

function openHunk(line: string): OpenHunk | null {
  const match = HUNK_HEADER.exec(line)
  if (match === null) {
    return null
  }
  const [, oldStart, oldCount, newStart, newCount] = match
  return {
    header: line,
    lines: [],
    oldNumber: Number(oldStart),
    newNumber: Number(newStart),
    oldLeft: oldCount === undefined ? 1 : Number(oldCount),
    newLeft: newCount === undefined ? 1 : Number(newCount),
  }
}

/** Adds one line of the hunk; false for a line no hunk holds. */
function addLine(hunk: OpenHunk, line: string): boolean {
  const content = line.slice(1)
  switch (line[0]) {
    case "+":
      hunk.lines.push({
        kind: "addition",
        content,
        oldNumber: null,
        newNumber: hunk.newNumber,
        noNewline: false,
      })
      hunk.newNumber += 1
      hunk.newLeft -= 1
      return true
    case "-":
      hunk.lines.push({
        kind: "deletion",
        content,
        oldNumber: hunk.oldNumber,
        newNumber: null,
        noNewline: false,
      })
      hunk.oldNumber += 1
      hunk.oldLeft -= 1
      return true
    // An empty line is a context line whose leading space was trimmed away
    // on the way, as some tools do.
    case " ":
    case undefined:
      hunk.lines.push({
        kind: "context",
        content,
        oldNumber: hunk.oldNumber,
        newNumber: hunk.newNumber,
        noNewline: false,
      })
      hunk.oldNumber += 1
      hunk.newNumber += 1
      hunk.oldLeft -= 1
      hunk.newLeft -= 1
      return true
    default:
      return false
  }
}

/** `\ No newline at end of file` speaks of the line before it. */
function markNoNewline(hunk: OpenHunk): void {
  const last = hunk.lines.pop()
  if (last !== undefined) {
    hunk.lines.push({ ...last, noNewline: true })
  }
}

function isComplete(hunk: OpenHunk): boolean {
  return hunk.oldLeft <= 0 && hunk.newLeft <= 0
}

/**
 * The hunks of a unified patch, or null when it is not one. Each hunk reads
 * as many lines as its header counts, so a blank line after the last one
 * (a trailing newline) is not taken for a line of the file.
 */
export function parsePatch(patch: string): FileDiff | null {
  const hunks: DiffHunk[] = []
  let hunk: OpenHunk | null = null
  for (const line of patch.split("\n")) {
    if (hunk !== null && line.startsWith(NO_NEWLINE_MARKER)) {
      markNoNewline(hunk)
      continue
    }
    if (hunk === null || isComplete(hunk)) {
      if (line === "" && hunk !== null) {
        continue
      }
      hunk = openHunk(line)
      if (hunk === null) {
        return null
      }
      hunks.push({ header: hunk.header, lines: hunk.lines })
      continue
    }
    if (!addLine(hunk, line)) {
      return null
    }
  }
  if (hunk !== null && !isComplete(hunk)) {
    return null
  }
  return { kind: "text", hunks, truncated: false }
}

// A file whose path changed and nothing else has no patch, and no line.
const PATH_ONLY_STATUSES: readonly PullRequestFileStatus[] = [
  "renamed",
  "copied",
  "unchanged",
]

/**
 * The diff of a file GitHub lists. GitHub sends no patch for a binary file
 * (and counts no line in it), nor for one whose diff is too large, which
 * then reads as cut short. Null for a patch that is not a unified diff.
 */
export function fileDiffOf(file: PatchedFile): FileDiff | null {
  if (file.patch !== null && file.patch !== "") {
    return parsePatch(file.patch)
  }
  const counted = file.additions + file.deletions > 0
  if (counted) {
    return { kind: "text", hunks: [], truncated: true }
  }
  return PATH_ONLY_STATUSES.includes(file.status)
    ? { kind: "text", hunks: [], truncated: false }
    : { kind: "binary" }
}
