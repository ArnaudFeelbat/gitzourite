import { createContext, useContext } from "react"

import type { MenuAction } from "../lib/menu-action"

/**
 * The branch a context menu was opened on, in plain strings: shared/ cannot
 * name the branches module's types. `remote` is the remote's name
 * (`origin`), `name` the branch's name on it (`feat/x`).
 */
export type BranchMenuSubject =
  | {
      readonly kind: "local"
      readonly name: string
      /** It is the branch checked out. */
      readonly isHead: boolean
      /** The remote branch it tracks; null when none, or when it is gone. */
      readonly upstream: {
        readonly remote: string
        readonly name: string
      } | null
    }
  | { readonly kind: "remote"; readonly remote: string; readonly name: string }

/** What every module adds to a branch's menu. */
export type BranchMenuActions = (
  branch: BranchMenuSubject
) => readonly MenuAction[]

const NO_ACTIONS: BranchMenuActions = () => []

/**
 * Every module's entries for a branch's menu. The app provides them from
 * the modules' `useBranchMenuActions`: shared/ cannot list the modules, and
 * the branches module may not import the modules that add entries.
 */
export const BranchMenuActionsContext =
  createContext<BranchMenuActions>(NO_ACTIONS)

/** The other modules' entries for a branch's menu; none outside the app. */
export function useContributedBranchActions(): BranchMenuActions {
  return useContext(BranchMenuActionsContext)
}
