import type { ReactNode } from "react"

import { BranchMenuActionsContext } from "@/shared/ui/hooks/use-branch-menu-actions"

import { GITZOURITE_MODULES } from "./modules"

/**
 * Every module's entries for a branch's menu, in the registry's order. The
 * registry is a fixed list, so each module's hook runs on every render in
 * the same order, as the rules of hooks require.
 */
export function BranchMenuActionsProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const contributors = GITZOURITE_MODULES.flatMap((module) =>
    module.useBranchMenuActions === undefined
      ? []
      : [module.useBranchMenuActions()]
  )
  return (
    <BranchMenuActionsContext
      value={(branch) => contributors.flatMap((actionsOf) => actionsOf(branch))}
    >
      {children}
    </BranchMenuActionsContext>
  )
}
