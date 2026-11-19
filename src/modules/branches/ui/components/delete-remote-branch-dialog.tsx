import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/components/ui/alert-dialog"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import { remoteBranchLabel, type RemoteBranchRef } from "../../domain/branch"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { toastFailure, toastGatewayError } from "./outcome-toasts"
import { remoteDeletionText } from "./remote-deletion-text"

/**
 * Asks before deleting a branch on its remote, naming it: it goes for
 * everyone who shares that remote. Local branches stay. Closes once git
 * answers, saying how it went in a toast.
 */
export function DeleteRemoteBranchDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<RemoteBranchRef>>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const remove = useMutation({
    mutationFn: ({ repository, subject }: OnRepository<RemoteBranchRef>) =>
      branches.remotes.deleteRemote(repository, subject),
    onSuccess: async (outcome, { subject }) => {
      dialog.close()
      if (!outcome.ok) {
        const { message, details } = remoteDeletionText(
          outcome.error,
          subject,
          t
        )
        toastFailure(message, details)
        return
      }
      toast.success(
        t("deleteRemote.done", { remote: remoteBranchLabel(outcome.value) })
      )
      await reload()
    },
    onError: (error) => {
      dialog.close()
      toastGatewayError(error)
    },
  })

  const { request } = dialog
  const names = {
    remote: request === null ? "" : remoteBranchLabel(request.subject),
    name: request?.subject.name ?? "",
    remoteName: request?.subject.remote ?? "",
  }
  return (
    <AlertDialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !remove.isPending) {
          dialog.close()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("deleteRemote.title", names)}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("deleteRemote.description", names)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            {t("deleteRemote.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => {
              if (request !== null) {
                remove.mutate(request)
              }
            }}
          >
            {remove.isPending && <Spinner aria-hidden />}
            {t("deleteRemote.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
