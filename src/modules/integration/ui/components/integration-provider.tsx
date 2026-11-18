import type { ReactNode } from "react"

import { useActiveRepository } from "@/modules/repositories"

import {
  IntegrationActionsContext,
  type IntegrationActions,
} from "../hooks/use-integration-actions"
import {
  useDialogRequest,
  type OnRepository,
} from "../hooks/use-dialog-request"
import { currentBranchOf } from "./current-branch"
import { MergeDialog, type MergeRequest } from "./merge-dialog"

/**
 * The integration's operations on the repository shown, for the branch
 * menus, the toolbar and the palette alike, and the dialogs they open. Each
 * says how it went in a toast, and reads the repository again in every
 * module once it changed it.
 */
export function IntegrationProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const repository = useActiveRepository()
  const merging = useDialogRequest<OnRepository<MergeRequest>>()

  const actions: IntegrationActions = {
    startMerge: (source) => {
      if (repository !== null) {
        merging.show({
          repository: repository.path,
          subject: { source, into: currentBranchOf(repository.head) },
        })
      }
    },
  }

  return (
    <IntegrationActionsContext value={actions}>
      {children}
      <MergeDialog dialog={merging} />
    </IntegrationActionsContext>
  )
}
