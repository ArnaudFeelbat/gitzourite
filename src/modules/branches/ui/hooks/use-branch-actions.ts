import { createContext, useContext } from "react"

import type { CheckoutTarget } from "../../domain/operations"

/**
 * The branch operations the sidebar, the toolbar and the palette share. One
 * set for the whole window, so an operation running is running everywhere
 * and cannot be sent twice from another place.
 */
export interface BranchActions {
  readonly checkout: (target: CheckoutTarget) => void
  readonly checkingOut: boolean
}

// The provider lives in branches-provider.tsx, so that each file exports
// either components or hooks, which Fast Refresh needs.
export const BranchActionsContext = createContext<BranchActions | null>(null)

export function useBranchActions(): BranchActions {
  const actions = useContext(BranchActionsContext)
  if (actions === null) {
    throw new Error("useBranchActions must be used inside <BranchesProvider>")
  }
  return actions
}
