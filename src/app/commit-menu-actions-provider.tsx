import type { ReactNode } from "react"

import { CommitMenuActionsContext } from "@/shared/ui/hooks/use-commit-menu-actions"
import { groupsFirst } from "@/shared/ui/lib/menu-action"

import { GITZOURITE_MODULES } from "./modules"

/**
 * Every module's entries for the menu of the commits selected in the
 * graph, in the registry's order, groups first. The registry is a fixed
 * list, so each module's hook runs on every render in the same order, as
 * the rules of hooks require.
 */
export function CommitMenuActionsProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const contributors = GITZOURITE_MODULES.flatMap((module) =>
    module.useCommitMenuActions === undefined
      ? []
      : [module.useCommitMenuActions()]
  )
  return (
    <CommitMenuActionsContext
      value={(selection) =>
        groupsFirst(contributors.flatMap((actionsOf) => actionsOf(selection)))
      }
    >
      {children}
    </CommitMenuActionsContext>
  )
}
