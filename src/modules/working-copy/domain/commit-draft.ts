import { messageFields } from "./commit-message"
import type { WorkingCopyStatus } from "./working-copy-status"

/** What the commit form holds while it is written. */
export interface CommitDraft {
  readonly summary: string
  readonly description: string
  readonly amend: boolean
  /**
   * The last commit's message the fields were filled with when Amend was
   * ticked, so unticking it can take that text back out.
   */
  readonly prefilled: string | null
}

export const EMPTY_DRAFT: CommitDraft = {
  summary: "",
  description: "",
  amend: false,
  prefilled: null,
}

function fieldsHold(draft: CommitDraft, message: string): boolean {
  const fields = messageFields(message)
  return (
    draft.summary === fields.summary && draft.description === fields.description
  )
}

/**
 * Ticks or unticks Amend. Ticked on empty fields, they take the last
 * commit's message; unticked while they still hold it untouched, they are
 * emptied again. Text the person wrote is never replaced.
 */
export function withAmend(
  draft: CommitDraft,
  amend: boolean,
  lastMessage: string | null
): CommitDraft {
  if (amend) {
    const empty = draft.summary.trim() === "" && draft.description.trim() === ""
    return empty && lastMessage !== null
      ? { ...messageFields(lastMessage), amend, prefilled: lastMessage }
      : { ...draft, amend, prefilled: null }
  }
  return draft.prefilled !== null && fieldsHold(draft, draft.prefilled)
    ? EMPTY_DRAFT
    : { ...draft, amend, prefilled: null }
}

/** Why the form cannot commit yet, in the order the person would fix it. */
export type CommitBlocker =
  "unmerged-files" | "no-commit-to-amend" | "nothing-staged" | "summary-missing"

export function commitBlocker(
  status: WorkingCopyStatus,
  draft: CommitDraft,
  hasLastCommit: boolean
): CommitBlocker | null {
  if (status.conflicted.length > 0) {
    return "unmerged-files"
  }
  if (draft.amend && !hasLastCommit) {
    return "no-commit-to-amend"
  }
  if (!draft.amend && status.staged.length === 0) {
    return "nothing-staged"
  }
  if (draft.summary.trim() === "") {
    return "summary-missing"
  }
  return null
}

/**
 * Whether the working copy is clean once what is staged is committed:
 * nothing unstaged, nothing unmerged.
 */
export function cleanAfterCommit(status: WorkingCopyStatus): boolean {
  return status.unstaged.length === 0 && status.conflicted.length === 0
}
