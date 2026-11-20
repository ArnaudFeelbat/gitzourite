import { createContext, useContext } from "react"

/**
 * The toolbar's Pull of the branch checked out, for views of modules that
 * may not import the integration module (the toast of a checkout that
 * found its branch diverged).
 */
export interface CurrentBranchPull {
  /**
   * The branch the pull would update, so a caller can tell it is still
   * the one it means: HEAD may have moved since.
   */
  readonly branch: string
  /** Pulls it in the session's mode, as the toolbar's button does. */
  readonly pull: () => void
  /** A pull is running: another would race it. */
  readonly running: boolean
}

/** Null where nothing provides it, or while no branch can be pulled. */
export const CurrentBranchPullContext = createContext<CurrentBranchPull | null>(
  null
)

/** The pull of the branch checked out; null while none can run. */
export function useCurrentBranchPull(): CurrentBranchPull | null {
  return useContext(CurrentBranchPullContext)
}
