import type { ReactNode } from "react"

import {
  GraphStashesContext,
  type GraphStashes,
} from "@/shared/ui/hooks/use-graph-stashes"

import { GITZOURITE_MODULES } from "./modules"

/**
 * Every module's stashes for the graph: the first module that knows a
 * stash answers for it. The registry is a fixed list, so each module's
 * hook runs on every render in the same order, as the rules of hooks
 * require.
 */
export function GraphStashesProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const contributors: readonly GraphStashes[] = GITZOURITE_MODULES.flatMap(
    (module) =>
      module.useGraphStashes === undefined ? [] : [module.useGraphStashes()]
  )
  return (
    <GraphStashesContext
      value={(repository, sha) => {
        for (const stashOf of contributors) {
          const stash = stashOf(repository, sha)
          if (stash !== null) {
            return stash
          }
        }
        return null
      }}
    >
      {children}
    </GraphStashesContext>
  )
}
