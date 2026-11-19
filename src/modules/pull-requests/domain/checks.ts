import { assertNever } from "@/shared/domain"

/**
 * Where a check stands. GitHub has two systems, check runs (Actions and
 * apps) and legacy commit statuses; both read as one of these.
 */
export type CheckState =
  "pending" | "success" | "failure" | "neutral" | "skipped" | "cancelled"

/** One check on a pull request's head commit. */
export interface Check {
  readonly name: string
  readonly state: CheckState
  /** Its page (a workflow run, a CI build); null when it gave none. */
  readonly url: string | null
}

/** All of a head commit's checks, in one word. */
export type CheckRollup = "none" | "pending" | "passing" | "failing"

function byName(left: Check, right: Check): number {
  return left.name < right.name ? -1 : left.name > right.name ? 1 : 0
}

/**
 * The check runs and the commit statuses as one list, by name, so the two
 * systems read as one. Both are kept when they share a name: they are
 * different checks, reported by different tools.
 */
export function combineChecks(
  runs: readonly Check[],
  statuses: readonly Check[]
): readonly Check[] {
  return [...runs, ...statuses].sort(byName)
}

/**
 * Failing as soon as one check failed or was cancelled, even while others
 * still run: the pull request will not go green. Neutral and skipped checks
 * do not hold anything up, as GitHub counts them.
 */
export function rollUpChecks(checks: readonly Check[]): CheckRollup {
  let pending = false
  for (const { state } of checks) {
    switch (state) {
      case "failure":
      case "cancelled":
        return "failing"
      case "pending":
        pending = true
        break
      case "success":
      case "neutral":
      case "skipped":
        break
      default:
        return assertNever(state)
    }
  }
  if (pending) {
    return "pending"
  }
  return checks.length === 0 ? "none" : "passing"
}
