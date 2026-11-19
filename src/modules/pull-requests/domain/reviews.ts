import { assertNever } from "@/shared/domain"

/** What a submitted review said. */
export type ReviewState =
  | "approved"
  | "changes-requested"
  | "commented"
  /** A maintainer dismissed it: it no longer counts. */
  | "dismissed"

/** A review someone submitted, as GitHub lists them. */
export interface Review {
  readonly reviewer: string
  readonly state: ReviewState
  readonly submittedAt: Date
}

/** Who a review is asked of: a person, or a team of the organization. */
export interface Reviewer {
  readonly kind: "user" | "team"
  /** A user's login, or a team's name. */
  readonly name: string
}

/** A pull request's submitted reviews, and whose review is still asked. */
export interface PullRequestReviews {
  readonly reviews: readonly Review[]
  readonly requested: readonly Reviewer[]
}

/** Where one reviewer stands on the pull request. */
export type ReviewerVerdict =
  | ReviewState
  /** Asked to review, and has not answered since. */
  | "pending"

export interface ReviewerStatus {
  readonly reviewer: Reviewer
  readonly verdict: ReviewerVerdict
}

/** Every reviewer's stand, in one word. */
export type ReviewRollup = "none" | "pending" | "approved" | "changes-requested"

/** Approved, changes requested and dismissed replace what came before. */
function isDecisive(state: ReviewState): boolean {
  switch (state) {
    case "approved":
    case "changes-requested":
    case "dismissed":
      return true
    case "commented":
      return false
    default:
      return assertNever(state)
  }
}

function chronologically(left: Review, right: Review): number {
  return left.submittedAt.getTime() - right.submittedAt.getTime()
}

/**
 * One status per reviewer, as GitHub's sidebar shows them: the latest
 * decisive review stands, a comment never overrides one (commenting after
 * approving still approves), and someone whose review is requested (again)
 * is pending, since GitHub asks them for a new one. Reviewers who answered
 * come first, in the order they first did, then those still asked.
 */
export function reviewerStatuses(
  reviews: readonly Review[],
  requested: readonly Reviewer[]
): readonly ReviewerStatus[] {
  const verdicts = new Map<string, ReviewState>()
  for (const { reviewer, state } of [...reviews].sort(chronologically)) {
    const earlier = verdicts.get(reviewer)
    if (earlier === undefined || isDecisive(state) || !isDecisive(earlier)) {
      verdicts.set(reviewer, state)
    }
  }
  const pendingUsers = new Set(
    requested.filter(({ kind }) => kind === "user").map(({ name }) => name)
  )
  const answered = [...verdicts]
    .filter(([login]) => !pendingUsers.has(login))
    .map(([login, verdict]): ReviewerStatus => ({
      reviewer: { kind: "user", name: login },
      verdict,
    }))
  const pending = requested.map((reviewer): ReviewerStatus => ({
    reviewer,
    verdict: "pending",
  }))
  return [...answered, ...pending]
}

/**
 * Changes requested by anyone outweigh every approval; approvals outweigh
 * reviews still awaited. Comments and dismissed reviews decide nothing.
 */
export function rollUpReviews(
  statuses: readonly ReviewerStatus[]
): ReviewRollup {
  const verdicts = new Set(statuses.map(({ verdict }) => verdict))
  if (verdicts.has("changes-requested")) {
    return "changes-requested"
  }
  if (verdicts.has("approved")) {
    return "approved"
  }
  return verdicts.has("pending") ? "pending" : "none"
}
