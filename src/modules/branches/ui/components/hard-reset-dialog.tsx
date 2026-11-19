import { useTranslation } from "react-i18next"

import { shortSha } from "@/modules/history"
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

import type { ResetRequest } from "../../domain/operations"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"

/**
 * Asks before a hard reset, naming the branch, the commit it goes back to,
 * and what is lost: its commits after that one, and every uncommitted
 * change to tracked files. The reset itself runs in the provider, which
 * closes the dialog once it ends.
 */
export function HardResetDialog({
  dialog,
  resetting,
  onConfirm,
}: {
  readonly dialog: DialogRequest<OnRepository<ResetRequest>>
  readonly resetting: boolean
  readonly onConfirm: (reset: OnRepository<ResetRequest>) => void
}) {
  const { t } = useTranslation("branches")
  const request = dialog.request
  const names = {
    branch: request?.subject.branch ?? "",
    sha: request === null ? "" : shortSha(request.subject.target),
  }

  return (
    <AlertDialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !resetting) {
          dialog.close()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("reset.hardTitle", names)}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("reset.hardDescription", names)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={resetting}>
            {t("reset.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={resetting}
            onClick={() => {
              if (request !== null) {
                onConfirm(request)
              }
            }}
          >
            {resetting && <Spinner aria-hidden />}
            {t("reset.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
