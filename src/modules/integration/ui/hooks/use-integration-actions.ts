import { createContext, useContext } from "react"

import type { MergeSource } from "../../domain/merge"

/**
 * The integration's operations the branch menus, the toolbar and the
 * palette share. One set for the whole window, so an operation running is
 * running everywhere and cannot be sent twice from another place.
 */
export interface IntegrationActions {
  /** Opens the merge dialog; with no source, the dialog asks for one. */
  readonly startMerge: (source: MergeSource | null) => void
}

// The provider lives in integration-provider.tsx, so that each file exports
// either components or hooks, which Fast Refresh needs.
export const IntegrationActionsContext =
  createContext<IntegrationActions | null>(null)

export function useIntegrationActions(): IntegrationActions {
  const actions = useContext(IntegrationActionsContext)
  if (actions === null) {
    throw new Error(
      "useIntegrationActions must be used inside <IntegrationProvider>"
    )
  }
  return actions
}
