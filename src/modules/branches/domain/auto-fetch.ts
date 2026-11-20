import { LOCAL_REMOTE, type BranchList } from "./branch"

/**
 * How long the repository shown goes without a fetch while the window is
 * shown: often enough for the sidebar to follow what others push, rarely
 * enough not to hammer the remote.
 */
export const AUTO_FETCH_INTERVAL_MS = 60_000

/** What the next automatic fetch depends on, read when it is due. */
export interface AutoFetchState {
  /** Milliseconds since the epoch. */
  readonly now: number
  /**
   * When the last fetch of the repository shown started, by hand or
   * automatic, or when it was shown, whichever came last.
   */
  readonly lastFetchAt: number
  /** A fetch, by hand or automatic, is running. */
  readonly fetching: boolean
  readonly hasRemote: boolean
}

/** Fetch now, or look again in `delay` milliseconds. */
export type AutoFetchTick =
  { readonly kind: "fetch" } | { readonly kind: "wait"; readonly delay: number }

/**
 * Whether the automatic fetch runs now. A fetch running or no remote skips
 * the turn, so a fetch is never sent twice and a failure is not retried
 * any sooner than a success.
 */
export function autoFetchTick({
  now,
  lastFetchAt,
  fetching,
  hasRemote,
}: AutoFetchState): AutoFetchTick {
  if (fetching || !hasRemote) {
    return { kind: "wait", delay: AUTO_FETCH_INTERVAL_MS }
  }
  const elapsed = now - lastFetchAt
  return elapsed >= AUTO_FETCH_INTERVAL_MS
    ? { kind: "fetch" }
    : { kind: "wait", delay: AUTO_FETCH_INTERVAL_MS - elapsed }
}

/**
 * Whether the repository has a remote to fetch from, as its branches show
 * it: a remote branch, or a local branch tracking one. A remote added and
 * never fetched shows none; a fetch by hand brings its branches in.
 */
export function hasRemote(list: BranchList): boolean {
  return (
    list.remote.length > 0 ||
    list.local.some(
      ({ upstream }) => upstream !== null && upstream.remote !== LOCAL_REMOTE
    )
  )
}
