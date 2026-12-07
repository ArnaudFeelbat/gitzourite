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

import type { TagDeletionRequest } from "../hooks/use-tag-actions"

interface DeleteTagDialogProps {
  readonly open: boolean
  /**
   * Kept once the dialog closes, so its text stays while it animates out.
   * Null only before the first request.
   */
  readonly request: TagDeletionRequest | null
  readonly running: boolean
  readonly onConfirm: (request: TagDeletionRequest) => void
  readonly onClose: () => void
}

/**
 * Asks before deleting a tag, naming it and where it goes: here, on
 * origin for everyone, or both. Cannot be closed nor confirmed again while
 * git runs.
 */
export function DeleteTagDialog({
  open,
  request,
  running,
  onConfirm,
  onClose,
}: DeleteTagDialogProps) {
  const { t } = useTranslation("tags")
  const name = request?.deletion.name ?? ""
  const place = request?.deletion.place ?? "local"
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
          <AlertDialogTitle>
            {t(`delete.title.${place}`, { name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(`delete.description.${place}`)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>
            {t("delete.cancel")}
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
            {t("delete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
