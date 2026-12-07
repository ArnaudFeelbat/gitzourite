import { useMutation } from "@tanstack/react-query"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { useReplaceSelection } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { assertNever } from "@/shared/domain"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import { stashPlace } from "../../domain/stash"
import {
  StashActionsContext,
  type StashActions,
  type StashRequest,
} from "../hooks/use-stash-actions"
import { DropStashDialog } from "./drop-stash-dialog"
import { toastFailure, toastGatewayError } from "./outcome-toasts"
import { outcomeText, pushFailureText, stashFailureText } from "./stash-text"

/** One stash operation, as the mutation runs it. */
type StashOperation =
  | { readonly kind: "push"; readonly repository: RepositoryPath }
  | {
      readonly kind: "apply" | "pop" | "drop"
      readonly request: StashRequest
    }

/**
 * The stash operations of the window, for the toolbar, the sidebar, the
 * graph's menu, the detail panel and the palette alike, and the drop's
 * confirmation. One runs at a time. Each says how it went in a toast and
 * reads the repository again in every module: the working copy, the
 * graph, the branches and the stashes. A stash that is gone, dropped or
 * popped, no longer holds the graph's selection: its base does.
 */
export function StashesProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { t, i18n } = useTranslation("stashes")
  const { stashes } = useContainer()
  const reload = useReloadRepository()
  const replaceSelection = useReplaceSelection()
  const [dialog, setDialog] = useState<{
    readonly open: boolean
    readonly request: StashRequest | null
  }>({ open: false, request: null })
  const closeDialog = () => {
    setDialog((current) => ({ ...current, open: false }))
  }

  /** Says how it went; true when the stash it named is gone since. */
  const report = async (operation: StashOperation): Promise<boolean> => {
    switch (operation.kind) {
      case "push": {
        const outcome = await stashes.operations.push(operation.repository)
        if (outcome.ok) {
          toast.success(t("done.push"))
        } else {
          const { message, details } = pushFailureText(outcome.error, t)
          toastFailure(message, details)
        }
        return false
      }
      case "apply":
      case "pop": {
        const { repository, stash } = operation.request
        const place = stashPlace(stash)
        const outcome = await stashes.operations[operation.kind](
          repository,
          stash.sha
        )
        if (!outcome.ok) {
          const { message, details } = stashFailureText(outcome.error, place, t)
          toastFailure(message, details)
          return outcome.error.kind === "not-found"
        }
        const { level, message } = outcomeText(
          operation.kind,
          outcome.value,
          place,
          t,
          i18n.language
        )
        toast[level](message)
        return operation.kind === "pop" && outcome.value.kind === "applied"
      }
      case "drop": {
        const { repository, stash } = operation.request
        const place = stashPlace(stash)
        const outcome = await stashes.operations.drop(repository, stash.sha)
        if (outcome.ok) {
          toast.success(t("done.drop", { place }))
        } else {
          const { message, details } = stashFailureText(outcome.error, place, t)
          toastFailure(message, details)
        }
        return true
      }
      default:
        return assertNever(operation)
    }
  }

  const run = useMutation({
    mutationFn: report,
    onSuccess: async (gone, operation) => {
      closeDialog()
      if (gone && operation.kind !== "push") {
        const { repository, stash } = operation.request
        replaceSelection(repository, stash.sha, stash.base)
      }
      await reload()
    },
    onError: (error) => {
      closeDialog()
      toastGatewayError(error)
    },
  })
  const send = (operation: StashOperation) => {
    if (!run.isPending) {
      run.mutate(operation)
    }
  }

  const actions: StashActions = {
    push: (repository) => {
      send({ kind: "push", repository })
    },
    apply: (request) => {
      send({ kind: "apply", request })
    },
    pop: (request) => {
      send({ kind: "pop", request })
    },
    askDrop: (request) => {
      if (!run.isPending) {
        setDialog({ open: true, request })
      }
    },
    running: run.isPending ? run.variables.kind : null,
  }
  return (
    <StashActionsContext value={actions}>
      {children}
      <DropStashDialog
        open={dialog.open}
        request={dialog.request}
        running={run.isPending && run.variables.kind === "drop"}
        onConfirm={(request) => {
          send({ kind: "drop", request })
        }}
        onClose={() => {
          if (!run.isPending) {
            closeDialog()
          }
        }}
      />
    </StashActionsContext>
  )
}
