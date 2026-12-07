import { createContext, useContext, type ReactElement } from "react"

import type { MenuEntry } from "../lib/menu-action"

/**
 * A stash as the graph shows it: a row of its own, whose panel and menu
 * are the module's that knows stashes. The graph does not know what a
 * stash holds, so it works without that module.
 */
export interface GraphStash {
  /** How its menu is named: "stash@{0}". */
  readonly label: string
  /** What the detail panel shows while it is selected. */
  readonly detailPanel: ReactElement
  /** What its context menu holds in the graph. */
  readonly menuEntries: readonly MenuEntry[]
}

/**
 * The stash of `repository` whose commit is `sha`, or null when `sha` is
 * not a stash the module knows (a commit, or a stash not read yet).
 */
export type GraphStashes = (
  repository: string,
  sha: string
) => GraphStash | null

const NO_STASHES: GraphStashes = () => null

/**
 * Every module's stashes for the graph. The app provides them from the
 * modules' `useGraphStashes`: shared/ cannot list the modules, and the
 * history may not import the module that knows stashes.
 */
export const GraphStashesContext = createContext<GraphStashes>(NO_STASHES)

/** The stashes the graph shows apart; none outside the app. */
export function useGraphStashes(): GraphStashes {
  return useContext(GraphStashesContext)
}
