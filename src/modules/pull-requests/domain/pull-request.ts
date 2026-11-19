import type { BranchName } from "@/modules/branches"
import type { CommitSha } from "@/modules/history"
import { assertNever, type Brand } from "@/shared/domain"

/** A pull request's number in its repository: `#42`. */
export type PullRequestNumber = Brand<number, "PullRequestNumber">

export function parsePullRequestNumber(
  value: number
): PullRequestNumber | null {
  // The brand is what this parser exists to give.
  return Number.isSafeInteger(value) && value > 0
    ? (value as PullRequestNumber)
    : null
}

/** A GitHub account, as a pull request names its author. */
export interface GitHubUser {
  readonly login: string
  readonly avatarUrl: string
}

/** The branch a pull request brings in. */
export interface PullRequestSource {
  readonly branch: BranchName
  /**
   * The branch lives in another repository (a fork, or one deleted since):
   * it is not this repository's to delete.
   */
  readonly fromFork: boolean
}

/** A pull request as the open list shows it. */
export interface PullRequestSummary {
  readonly number: PullRequestNumber
  readonly title: string
  /** Null once the author's account is deleted. */
  readonly author: GitHubUser | null
  readonly source: PullRequestSource
  readonly target: BranchName
  readonly draft: boolean
  readonly updatedAt: Date
  /** The pull request's page on github.com. */
  readonly htmlUrl: string
}

export type PullRequestState = "open" | "closed" | "merged"

/**
 * Whether GitHub would merge the pull request now, from its `mergeable` and
 * `mergeable_state`. GitHub computes it in the background after each push,
 * so it may not be known yet.
 */
export type Mergeability =
  /** GitHub is still computing it: ask again in a moment. */
  | "checking"
  /** Mergeable, every check passing (pre-receive hooks included). */
  | "clean"
  /** Mergeable, but some checks that are not required fail or run. */
  | "unstable"
  /** The target moved on, and the branch protection wants it up to date. */
  | "behind"
  /** The branch protection refuses it: a required review or check is missing. */
  | "blocked"
  /** Its changes conflict with the target's. */
  | "conflicting"
  /** A draft is never merged. */
  | "draft"

/** Whether GitHub would merge it now, as the merge dialog may offer it. */
export function canMerge(mergeability: Mergeability): boolean {
  switch (mergeability) {
    case "clean":
    case "unstable":
      return true
    case "checking":
    case "behind":
    case "blocked":
    case "conflicting":
    case "draft":
      return false
    default:
      return assertNever(mergeability)
  }
}

/** A pull request with what its own page shows. */
export interface PullRequestDetail extends PullRequestSummary {
  /** Markdown, as written; null when the author wrote none. */
  readonly body: string | null
  readonly state: PullRequestState
  /** The source branch's tip: what a merge would bring in, and the checks ran on. */
  readonly headSha: CommitSha
  readonly mergeability: Mergeability
}
