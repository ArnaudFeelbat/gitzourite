import type { Brand } from "@/shared/domain"

/** A commit's full id: 40 hex digits (sha-1) or 64 (sha-256), lowercase. */
export type CommitSha = Brand<string, "CommitSha">

const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

export function parseCommitSha(text: string): CommitSha | null {
  // The brand is what this parser exists to give.
  return FULL_SHA.test(text) ? (text as CommitSha) : null
}

// What git itself abbreviates a commit to, by default.
const SHORT_SHA_LENGTH = 7

export function shortSha(sha: CommitSha): string {
  return sha.slice(0, SHORT_SHA_LENGTH)
}

/** Who wrote or committed a commit, and when. */
export interface Signature {
  readonly name: string
  readonly email: string
  readonly date: Date
}

/**
 * What a row of the history stands for: a commit, or a stash entry, whose
 * own commit the history shows on its base alone.
 */
export type RowKind = "commit" | "stash"

/** A commit as a row of the history shows it. */
export interface CommitSummary {
  readonly sha: CommitSha
  /**
   * The first parent first; none for a root commit. A stash's only parent
   * is its base: the commits git keeps inside a stash are not history.
   */
  readonly parents: readonly CommitSha[]
  readonly kind: RowKind
  readonly author: Signature
  readonly committer: Signature
  /** The message's first line. */
  readonly subject: string
}

/** Whether the committer is someone else than the author, or committed later. */
export function committedByAnother(commit: {
  readonly author: Signature
  readonly committer: Signature
}): boolean {
  return (
    commit.author.name !== commit.committer.name ||
    commit.author.email !== commit.committer.email
  )
}

/** A message, as its summary line and the body after the blank line. */
export interface SplitMessage {
  readonly summary: string
  /** Empty when the message is one line. */
  readonly body: string
}

/**
 * Git's own split: the summary is the first paragraph joined on one line,
 * the body what follows the first blank line.
 */
export function splitMessage(message: string): SplitMessage {
  const lines = message.replace(/\r\n/g, "\n").split("\n")
  const blank = lines.findIndex((line) => line.trim() === "")
  const summaryLines = blank === -1 ? lines : lines.slice(0, blank)
  const bodyLines = blank === -1 ? [] : lines.slice(blank + 1)
  return {
    summary: summaryLines
      .map((line) => line.trim())
      .join(" ")
      .trim(),
    body: bodyLines.join("\n").trim(),
  }
}
