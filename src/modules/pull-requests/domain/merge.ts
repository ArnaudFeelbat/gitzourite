import type { BranchName } from "@/modules/branches"
import type { CommitSha } from "@/modules/history"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"

import type {
  PullRequestDetail,
  PullRequestNumber,
  PullRequestSummary,
} from "./pull-request"

/**
 * How GitHub lands a pull request: a merge commit, or its changes squashed
 * into one commit. GitHub's third method, rebase, is not offered in V1.
 */
export type MergeMethod = "merge" | "squash"

/** Every method V1 offers, in the order the merge dialog lists them. */
const MERGE_METHODS: readonly MergeMethod[] = ["merge", "squash"]

/** Which methods the repository's settings on GitHub allow. */
export type AllowedMergeMethods = Readonly<Record<MergeMethod, boolean>>

/**
 * The method the merge dialog starts on: the first the repository allows,
 * or null when it allows none V1 offers (a rebase-only repository).
 */
export function preferredMergeMethod(
  allowed: AllowedMergeMethods
): MergeMethod | null {
  return MERGE_METHODS.find((method) => allowed[method]) ?? null
}

/** The commit a merge makes: its first line, and the rest. */
export interface MergeMessage {
  readonly title: string
  readonly body: string
}

/**
 * The message the merge dialog starts with, as GitHub words its own: a
 * merge commit names the pull request and its branch, the title below it;
 * a squash takes the title, the number appended.
 */
export function defaultMergeMessage(
  pullRequest: Pick<PullRequestSummary, "number" | "title" | "source">,
  method: MergeMethod
): MergeMessage {
  const { number, title, source } = pullRequest
  switch (method) {
    case "merge":
      return {
        title: `Merge pull request #${number} from ${source.branch}`,
        body: title,
      }
    case "squash":
      return { title: `${title} (#${number})`, body: "" }
    default:
      return assertNever(method)
  }
}

/**
 * The method the merge dialog is on: the one picked while the repository
 * allows it, else the preferred one (the settings may change under it).
 */
export function chosenMergeMethod(
  picked: MergeMethod | null,
  allowed: AllowedMergeMethods
): MergeMethod | null {
  return picked !== null && allowed[picked]
    ? picked
    : preferredMergeMethod(allowed)
}

/** What the user typed over the default message; null where untouched. */
export interface MergeMessageEdits {
  readonly title: string | null
  readonly body: string | null
}

/**
 * The message the merge dialog shows: each part the user edited as typed,
 * kept across a switch of method; each part untouched follows the method.
 */
export function editedMergeMessage(
  pullRequest: Pick<PullRequestSummary, "number" | "title" | "source">,
  method: MergeMethod,
  edits: MergeMessageEdits
): MergeMessage {
  const preset = defaultMergeMessage(pullRequest, method)
  return {
    title: edits.title ?? preset.title,
    body: edits.body ?? preset.body,
  }
}

/** What the user chose in the merge dialog. */
export interface MergeChoice {
  readonly method: MergeMethod
  readonly message: MergeMessage
  /** Off unless the user ticks it. */
  readonly deleteSourceBranch: boolean
}

/** A merge, as sent to GitHub. */
export interface MergeRequest {
  readonly number: PullRequestNumber
  /**
   * The head the user saw: GitHub refuses the merge if the branch moved
   * since, so nothing unseen is merged.
   */
  readonly expectedHead: CommitSha
  readonly method: MergeMethod
  /** Trimmed; the title is never empty. */
  readonly message: MergeMessage
  /** The source branch to delete once merged; null to keep it. */
  readonly deleteSourceBranch: BranchName | null
}

/** Why a merge cannot be asked for as chosen. */
export type MergeChoiceProblem = { readonly kind: "empty-title" }

/**
 * Whether the source branch may be deleted after the merge: never one
 * from a fork, which belongs to another repository.
 */
export function canDeleteSourceBranch(
  pullRequest: Pick<PullRequestSummary, "source">
): boolean {
  return !pullRequest.source.fromFork
}

/** The merge of `pullRequest` the user chose, ready for GitHub. */
export function mergeRequestOf(
  pullRequest: PullRequestDetail,
  choice: MergeChoice
): Result<MergeRequest, MergeChoiceProblem> {
  const title = choice.message.title.trim()
  if (title === "") {
    return fail({ kind: "empty-title" })
  }
  const deletes =
    choice.deleteSourceBranch && canDeleteSourceBranch(pullRequest)
  return succeed({
    number: pullRequest.number,
    expectedHead: pullRequest.headSha,
    method: choice.method,
    message: { title, body: choice.message.body.trim() },
    deleteSourceBranch: deletes ? pullRequest.source.branch : null,
  })
}

/** What became of the source branch after a merge. */
export type SourceBranchFate =
  /** It was not asked to be deleted. */
  | "kept"
  /** It is deleted, or was already gone. */
  | "deleted"
  /**
   * GitHub refused to delete it (a protected branch, missing rights), or
   * could not be reached: the merge itself is done.
   */
  | "not-deleted"

/** A pull request GitHub merged. */
export interface MergedPullRequest {
  /** The commit the merge made on the target branch. */
  readonly sha: CommitSha
  readonly sourceBranch: SourceBranchFate
}

/** GitHub's own words, for the collapsible details. */
type Details = string | null

/** Why GitHub refused a merge, as an outcome the merge dialog explains. */
export type MergeRefusal =
  /** It conflicts with the target, is a draft, or is not mergeable yet. */
  | { readonly kind: "not-mergeable"; readonly details: Details }
  /** Someone pushed to the branch since it was read: review it again. */
  | { readonly kind: "head-moved"; readonly details: Details }
  /** The repository's settings disable this method. */
  | { readonly kind: "method-not-allowed"; readonly details: Details }
  /** A branch protection rule refuses it: a review or a check is missing. */
  | { readonly kind: "branch-protected"; readonly details: Details }
