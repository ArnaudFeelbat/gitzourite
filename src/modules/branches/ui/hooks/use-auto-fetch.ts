import { useEffect, useEffectEvent } from "react"

import type { RepositoryPath } from "@/modules/repositories"

import {
  AUTO_FETCH_INTERVAL_MS,
  autoFetchTick,
  hasRemote,
} from "../../domain/auto-fetch"
import { useBranchList } from "./use-branches"

/** The fetches of the repository shown, by hand and automatic. */
export interface FetchActivity {
  /** A fetch, by hand or automatic, is running. */
  readonly fetching: boolean
  /** When the last one started, in milliseconds since the epoch; 0 for none. */
  readonly lastStartedAt: number
  /** Starts an automatic fetch of `repository`. */
  readonly start: (repository: RepositoryPath) => void
}

/**
 * Fetches the repository shown every AUTO_FETCH_INTERVAL_MS while the
 * window is visible, so its remote branches and the ↑/↓ counts follow what
 * others push. Paused while hidden; once shown again it fetches at once if
 * the interval went by meanwhile.
 */
export function useAutoFetch(
  repository: RepositoryPath | null,
  activity: FetchActivity
): void {
  const list = useBranchList(repository)
  const remote = list.data !== undefined && hasRemote(list.data)

  /** Fetches if due; answers how long until it should look again. */
  const tick = useEffectEvent(
    (path: RepositoryPath, shownAt: number): number => {
      const next = autoFetchTick({
        now: Date.now(),
        lastFetchAt: Math.max(shownAt, activity.lastStartedAt),
        fetching: activity.fetching,
        hasRemote: remote,
      })
      if (next.kind === "wait") {
        return next.delay
      }
      activity.start(path)
      return AUTO_FETCH_INTERVAL_MS
    }
  )

  // A timer, paused while the document is hidden: both outside React.
  useEffect(() => {
    if (repository === null) {
      return undefined
    }
    // A tab just shown was read just now: its first fetch is an interval away.
    const shownAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    // Looks again on every turn of the timer, and whenever the window is
    // shown or focused: what is due then runs at once.
    const run = () => {
      clearTimeout(timer)
      if (document.visibilityState === "visible") {
        timer = setTimeout(run, tick(repository, shownAt))
      }
    }
    run()
    document.addEventListener("visibilitychange", run)
    window.addEventListener("focus", run)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", run)
      window.removeEventListener("focus", run)
    }
  }, [repository])
}
