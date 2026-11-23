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

import { remoteBranchLabel } from "../../domain/branch"
import type { BranchDeletion } from "../hooks/use-branch-deletion"
import { GitDetails } from "./git-details"

/**
 * Deleting a local branch, and its remote branch too when asked: a
 * confirmation naming what goes, then, when git says the local branch is
 * not merged, a second one saying its commits may be lost. Only that
 * second one forces the deletion.
 */
export function DeleteBranchDialogs({
  deletion,
}: {
  readonly deletion: BranchDeletion
}) {
  const { t } = useTranslation("branches")
  const { step, running } = deletion
  const target = deletion.request?.subject
  const branch = target?.branch ?? ""
  const remote =
    target?.remote == null ? null : remoteBranchLabel(target.remote)
  const keepOpen = (open: boolean) => {
    if (!open) {
      deletion.close()
    }
  }
  const spinner = running && <Spinner aria-hidden />

  return (
    <>
      <AlertDialog open={step.kind === "confirm"} onOpenChange={keepOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {remote === null
                ? t("delete.title", { branch })
                : t("deleteBoth.title", { branch, remote })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {remote === null
                ? t("delete.description", { branch })
                : t("deleteBoth.description", { branch, remote })}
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
                deletion.confirm(false)
              }}
            >
              {spinner}
              {t("delete.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={step.kind === "unmerged"} onOpenChange={keepOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("delete.unmergedTitle", { branch })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {remote === null
                ? t("delete.unmergedDescription", { branch })
                : t("deleteBoth.unmergedDescription", { branch, remote })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {step.kind === "unmerged" && step.details !== null && (
            <GitDetails details={step.details} />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={running}>
              {t("delete.keep")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={running}
              onClick={() => {
                deletion.confirm(true)
              }}
            >
              {spinner}
              {t("delete.force")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
