import type { MockChange, MockFile, MockSignature } from "./mock-git-types"
import { seededRandom, seedOf } from "./mock-random"

/** Who commits on the fictional machine. */
export const MOCK_YOU: Omit<MockSignature, "date"> = {
  name: "Vous",
  email: "vous@example.com",
}

/**
 * A stable, well-formed id for a new commit: distinct for each commit of
 * a repository of `commitCount` commits, with these parents and summary.
 */
export function freshSha(
  commitCount: number,
  parents: readonly string[],
  summary: string
): string {
  const random = seededRandom(
    seedOf(`${commitCount}|${parents.join(",")}|${summary}`)
  )
  return Array.from({ length: 5 }, () =>
    Math.floor(random.next() * 2 ** 32)
      .toString(16)
      .padStart(8, "0")
  ).join("")
}

/** A staged change as the commit that takes it records it. */
export function committedFileOf(change: MockChange): MockFile {
  const lines =
    change.diff.kind === "text"
      ? change.diff.hunks.flatMap((hunk) => hunk.lines)
      : null
  return {
    status: change.status === "untracked" ? "added" : change.status,
    path: change.path,
    oldPath: change.oldPath,
    additions:
      lines === null
        ? null
        : lines.filter(({ kind }) => kind === "addition").length,
    deletions:
      lines === null
        ? null
        : lines.filter(({ kind }) => kind === "deletion").length,
    diff: change.diff,
  }
}

/** Files of one commit: those of `kept`, with `added` over them by path. */
export function withFiles(
  kept: readonly MockFile[],
  added: readonly MockFile[]
): readonly MockFile[] {
  const replaced = new Set(added.map(({ path }) => path))
  return [...kept.filter(({ path }) => !replaced.has(path)), ...added]
}

/**
 * The fictional commit-msg hook refuses a message that says the work is
 * not done, so the hook's refusal can be seen with any repository, from a
 * commit, a squash merge or a continue.
 */
const REFUSED_WORD = /\bwip\b/i

/** Whether the fictional hook refuses a message with these parts. */
export function refusedByHook(...parts: readonly string[]): boolean {
  return parts.some((part) => REFUSED_WORD.test(part))
}

/** What the fictional hook prints when it refuses. */
export function hookRefusal(): string {
  return [
    "commit-msg: the message says WIP; finish the work before committing it.",
    "hint: remove WIP from the message, or commit with the hook disabled.",
  ].join("\n")
}
