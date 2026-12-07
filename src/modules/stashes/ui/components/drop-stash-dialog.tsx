import { useTranslation } from "react-i18next"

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

import { stashPlace } from "../../domain/stash"
import type { StashRequest } from "../hooks/use-stash-actions"

interface DropStashDialogProps {
  readonly open: boolean
  /**
   * Kept once the dialog closes, so its text stays while it animates out.
   * Null only before the first request.
   */
  readonly request: StashRequest | null
  readonly running: boolean
  readonly onConfirm: (request: StashRequest) => void
  readonly onClose: () => void
}

/**
 * Asks before dropping a stash, naming it by its place and its message,
 * and saying it cannot be undone. Cannot be closed nor confirmed again
 * while git runs.
 */
export function DropStashDialog({
  open,
  request,
  running,
  onConfirm,
  onClose,
}: DropStashDialogProps) {
  const { t } = useTranslation("stashes")
  const place = request === null ? "" : stashPlace(request.stash)
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !running) {
          onClose()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("drop.title", { place })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("drop.description", { message: request?.stash.message ?? "" })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>
            {t("drop.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={running}
            onClick={() => {
              if (request !== null) {
                onConfirm(request)
              }
            }}
          >
            {running && <Spinner aria-hidden />}
            {t("drop.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
