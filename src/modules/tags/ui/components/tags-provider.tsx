import { useMutation } from "@tanstack/react-query"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { useFocusGraph } from "@/modules/history"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  TagActionsContext,
  type TagActions,
  type TagDeletionRequest,
} from "../hooks/use-tag-actions"
import { DeleteTagDialog } from "./delete-tag-dialog"
import { deletionFailureText } from "./deletion-text"
import { toastFailure, toastGatewayError } from "./outcome-toasts"

/**
 * The tag deletion of the window, for the sidebar and the graph's menu
 * alike, and its confirmation. It closes once git answers, saying how it
 * went in a toast, and reads the repository again in every module once a
 * tag went: the sidebar's tags and the graph's labels.
 */
export function TagsProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("tags")
  const { tags } = useContainer()
  const reload = useReloadRepository()
  const focusGraph = useFocusGraph()
  const [dialog, setDialog] = useState<{
    readonly open: boolean
    readonly request: TagDeletionRequest | null
  }>({ open: false, request: null })
  const close = () => {
    setDialog((current) => ({ ...current, open: false }))
  }

  const remove = useMutation({
    mutationFn: ({ repository, deletion }: TagDeletionRequest) =>
      tags.operations.delete(repository, deletion),
    onSuccess: async (outcome, { deletion }) => {
      close()
      if (!outcome.ok) {
        const { message, details } = deletionFailureText(
          outcome.error,
          deletion.name,
          t
        )
        toastFailure(message, details)
        return
      }
      const { name, place } = outcome.value
      toast.success(t(`delete.done.${place}`, { name }))
      // The row the menu was opened on is gone with the local tag: the
      // keyboard goes to the graph rather than to nowhere.
      if (place !== "origin") {
        focusGraph()
      }
      await reload()
    },
    onError: (error) => {
      close()
      toastGatewayError(error)
    },
  })

  const actions: TagActions = {
    askDelete: (request) => {
      if (!remove.isPending) {
        setDialog({ open: true, request })
      }
    },
    deleting: remove.isPending,
  }
  return (
    <TagActionsContext value={actions}>
      {children}
      <DeleteTagDialog
        open={dialog.open}
        request={dialog.request}
        running={remove.isPending}
        onConfirm={(request) => {
          if (!remove.isPending) {
            remove.mutate(request)
          }
        }}
        onClose={() => {
          if (!remove.isPending) {
            close()
          }
        }}
      />
    </TagActionsContext>
  )
}
