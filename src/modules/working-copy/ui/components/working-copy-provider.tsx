import { useMutation } from "@tanstack/react-query"
import type { ReactNode } from "react"

import { useContainer } from "@/composition/container-context"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"
import { assertNever } from "@/shared/domain"

import { useInvalidateWorkingCopy } from "../hooks/use-working-copy"
import {
  StagingActionsContext,
  type StagingOperation,
} from "../hooks/use-staging-actions"
import type { FileChange } from "../../domain/working-copy-status"
import { toastGatewayError } from "./outcome-toasts"

interface StagingRequest {
  readonly repository: RepositoryPath
  readonly operation: StagingOperation
  /** The change a one-file operation moves. */
  readonly change: FileChange | null
}

/**
 * The working copy's operations on the repository shown, for the staging
 * panel and the palette alike. Staging only changes the working copy, so
 * only it is read again.
 */
export function WorkingCopyProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { workingCopy } = useContainer()
  const repository = useActiveRepository()
  const invalidate = useInvalidateWorkingCopy()

  const staging = useMutation({
    mutationFn: ({ repository: path, operation, change }: StagingRequest) => {
      const port = workingCopy.workingCopy
      switch (operation.kind) {
        case "stage":
          return change === null ? Promise.resolve() : port.stage(path, change)
        case "unstage":
          return change === null
            ? Promise.resolve()
            : port.unstage(path, change)
        case "stage-all":
          return port.stageAll(path)
        case "unstage-all":
          return port.unstageAll(path)
        default:
          return assertNever(operation)
      }
    },
    onError: toastGatewayError,
    // Read again either way: a failure may have staged part of it.
    onSettled: (_outcome, _error, { repository: path }) => invalidate(path),
  })

  // One at a time, on the repository shown.
  const run = (operation: StagingOperation, change: FileChange | null) => {
    if (repository !== null && !staging.isPending) {
      staging.mutate({ repository: repository.path, operation, change })
    }
  }

  return (
    <StagingActionsContext
      value={{
        stage: (change) => {
          run({ kind: "stage", path: change.path }, change)
        },
        unstage: (change) => {
          run({ kind: "unstage", path: change.path }, change)
        },
        stageAll: () => {
          run({ kind: "stage-all" }, null)
        },
        unstageAll: () => {
          run({ kind: "unstage-all" }, null)
        },
        running: staging.isPending ? staging.variables.operation : null,
      }}
    >
      {children}
    </StagingActionsContext>
  )
}
