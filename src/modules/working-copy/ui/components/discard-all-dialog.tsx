import { useTranslation } from "react-i18next"

import type { RepositoryPath } from "@/modules/repositories"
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

import {
  changedFileCount,
  untrackedFileCount,
} from "../../domain/working-copy-status"
import { useWorkingCopyStatus } from "../hooks/use-working-copy"

/**
 * Asks before discarding every change, naming how many tracked files go
 * back to the last commit and how many untracked ones are deleted, for good. The
 * discard runs in the provider, which closes the dialog once it ends.
 */
export function DiscardAllDialog({
  repository,
  open,
  discarding,
  onClose,
  onConfirm,
}: {
  readonly repository: RepositoryPath | null
  readonly open: boolean
  readonly discarding: boolean
  readonly onClose: () => void
  readonly onConfirm: () => void
}) {
  const { t, i18n } = useTranslation("workingCopy")
  const status = useWorkingCopyStatus(repository).data
  const format = new Intl.NumberFormat(i18n.language)
  const untracked = status === undefined ? 0 : untrackedFileCount(status)
  // An untracked file is deleted, not put back: it is counted apart.
  const tracked =
    status === undefined ? 0 : changedFileCount(status) - untracked

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !discarding) {
          onClose()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("discard.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tracked > 0 &&
              t("discard.description", {
                count: tracked,
                formattedCount: format.format(tracked),
              })}{" "}
            {untracked > 0 &&
              t("discard.untracked", {
                count: untracked,
                formattedCount: format.format(untracked),
              })}{" "}
            {t("discard.irreversible")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={discarding}>
            {t("discard.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={discarding}
            onClick={onConfirm}
          >
            {discarding && <Spinner aria-hidden />}
            {t("discard.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
