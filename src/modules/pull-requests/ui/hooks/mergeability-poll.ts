import type { PullRequestDetail } from "../../domain/pull-request"

/**
 * How often to ask again while GitHub is still working out whether a pull
 * request can be merged: it usually knows within seconds of a push.
 */
export const CHECKING_POLL_INTERVAL = 3000

/**
 * The refetch interval of a pull request's query: a few seconds while its
 * mergeability is being checked, none once it is known (or not read yet).
 */
export function mergeabilityPollInterval(
  detail: PullRequestDetail | undefined
): number | false {
  return detail?.state === "open" && detail.mergeability === "checking"
    ? CHECKING_POLL_INTERVAL
    : false
}
