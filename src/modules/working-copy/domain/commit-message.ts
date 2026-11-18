import { fail, succeed, type Result } from "@/shared/domain"

/**
 * The git conventions a message is checked against, as hints only: a
 * summary of at most 50 characters reads whole in every tool, and body
 * lines of at most 72 do in a terminal. Git itself accepts any length.
 */
export const SUMMARY_LENGTH_HINT = 50
export const BODY_LINE_LENGTH_HINT = 72

/** A message git will accept: a summary that is not blank. */
export interface CommitMessage {
  /** One line, trimmed. */
  readonly summary: string
  /** The paragraphs after it; empty when there are none. */
  readonly description: string
}

export type CommitMessageProblem = { readonly kind: "summary-missing" }

/**
 * The message of the commit form. The summary is trimmed and must hold
 * something; the description keeps its inner layout, only its blank edges
 * go, as git's `whitespace` cleanup would.
 */
export function parseCommitMessage(
  summary: string,
  description: string
): Result<CommitMessage, CommitMessageProblem> {
  const trimmed = summary.trim()
  if (trimmed === "") {
    return fail({ kind: "summary-missing" })
  }
  return succeed({
    summary: trimmed,
    description: description.replace(/^\s*\n/, "").trimEnd(),
  })
}

/** A convention the message breaks, for the form to point out. */
export type CommitMessageHint =
  | { readonly kind: "summary-long"; readonly length: number }
  /** `line` counts from 1, within the description. */
  | { readonly kind: "body-line-long"; readonly line: number }

/** What the message could do better, in reading order; none blocks it. */
export function commitMessageHints(
  summary: string,
  description: string
): readonly CommitMessageHint[] {
  const hints: CommitMessageHint[] = []
  const length = characterCount(summary.trim())
  if (length > SUMMARY_LENGTH_HINT) {
    hints.push({ kind: "summary-long", length })
  }
  const long = description
    .split("\n")
    .findIndex((line) => characterCount(line) > BODY_LINE_LENGTH_HINT)
  if (long !== -1) {
    hints.push({ kind: "body-line-long", line: long + 1 })
  }
  return hints
}

// Graphemes do not depend on the reader's language.
const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" })

/** Characters as a person counts them: an emoji or an accent is one. */
export function characterCount(text: string): number {
  return Array.from(GRAPHEMES.segment(text)).length
}

/**
 * A commit's message as the form's two fields: the first line, and what
 * follows it without the blank line between.
 */
export function messageFields(message: string): {
  readonly summary: string
  readonly description: string
} {
  const normalized = message.replace(/\r\n/g, "\n")
  const newline = normalized.indexOf("\n")
  if (newline === -1) {
    return { summary: normalized.trim(), description: "" }
  }
  return {
    summary: normalized.slice(0, newline).trim(),
    description: normalized
      .slice(newline + 1)
      .replace(/^\s*\n/, "")
      .trimEnd(),
  }
}
