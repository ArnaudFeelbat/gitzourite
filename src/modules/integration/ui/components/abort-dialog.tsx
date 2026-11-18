import { useTranslation } from "react-i18next"

import type { BranchName } from "@/modules/branches"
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

import type { OngoingOperation } from "../../domain/operation"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { intoLabel } from "./current-branch"
import { operationName } from "./operation-text"

/** The operation to abort, and the branch it puts back. */
export interface AbortSubject {
  readonly operation: OngoingOperation
  /** Null on a detached HEAD. */
  readonly into: BranchName | null
}

interface AbortDialogProps {
  readonly dialog: DialogRequest<OnRepository<AbortSubject>>
  /** While the abort runs, the dialog can be neither confirmed nor closed. */
  readonly running: boolean
  readonly onAbort: (request: OnRepository<AbortSubject>) => void
}

/**
 * Confirms aborting the operation in progress, naming what it discards:
 * what it brought, the conflicts' resolutions, and where the branch goes
 * back to.
 */
export function AbortDialog({ dialog, running, onAbort }: AbortDialogProps) {
  const { t } = useTranslation("integration")
  const { request } = dialog
  const operation =
    request === null ? "" : operationName(request.subject.operation)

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
          <AlertDialogTitle>
            {t("resolve.abortDialog.title", { operation })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("resolve.abortDialog.description", {
              operation,
              into: intoLabel(request?.subject.into ?? null),
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>
            {t("resolve.abortDialog.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={running || request === null}
            onClick={() => {
              if (request !== null) {
                onAbort(request)
              }
            }}
          >
            {running && <Spinner aria-hidden />}
            {t("resolve.abortDialog.confirm", { operation })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
