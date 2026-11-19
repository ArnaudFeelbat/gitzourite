import { TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Alert, AlertDescription } from "@/shared/ui/components/ui/alert"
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

import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { rebaseEndsOf, type RebaseSubject } from "../hooks/use-commit-rebase"

interface RebaseConfirmDialogProps {
  readonly dialog: DialogRequest<OnRepository<RebaseSubject>>
  /** While git rebases, the dialog can be neither confirmed nor closed. */
  readonly running: boolean
  readonly onConfirm: (request: OnRepository<RebaseSubject>) => void
}

/**
 * Confirms dropping a commit, or moving one a remote branch holds, naming
 * the commit and the branch rewritten, and, for a pushed commit, that
 * publishing will need a force push.
 */
export function RebaseConfirmDialog({
  dialog,
  running,
  onConfirm,
}: RebaseConfirmDialogProps) {
  const { t } = useTranslation("integration")
  const { request } = dialog
  const subject = request?.subject ?? null
  const ends =
    subject === null
      ? { sha: "", subject: "", branch: "" }
      : rebaseEndsOf(subject)
  const drop = subject?.action !== "move-down"

  return (
    <AlertDialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !running) {
          dialog.close()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">
            {drop
              ? t("rebase.drop.title", { ...ends })
              : t("rebase.moveDown.title", { ...ends })}
          </AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {drop
              ? t("rebase.drop.description", { ...ends })
              : t("rebase.moveDown.description", { ...ends })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {subject?.pushed === true && (
          <Alert>
            <TriangleAlertIcon />
            <AlertDescription>
              {t("rebase.pushed", { ...ends })}
            </AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>
            {t("rebase.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={drop ? "destructive" : "default"}
            disabled={running || request === null}
            onClick={() => {
              if (request !== null) {
                onConfirm(request)
              }
            }}
          >
            {running && <Spinner aria-hidden />}
            {drop ? t("rebase.drop.confirm") : t("rebase.moveDown.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
