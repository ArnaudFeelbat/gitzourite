import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { assertNever } from "@/shared/domain"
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

import {
  deleteBranches,
  type DeleteBranchesFailure,
  type DeletedBranches,
} from "../../application/use-cases/delete-branches"
import { remoteBranchLabel } from "../../domain/branch"
import type { DeleteTarget } from "../hooks/use-branch-actions"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { GitDetails } from "./git-details"
import { toastFailure, toastGatewayError } from "./outcome-toasts"
import { remoteDeletionText } from "./remote-deletion-text"

/** Git refused `-d`: the next confirmation is for `-D`, with git's words. */
interface Unmerged {
  readonly details: string | null
}

/**
 * Deleting a local branch, and its remote branch too when asked: a
 * confirmation naming what goes, then, when git says the local branch is
 * not merged, a second one saying its commits may be lost. Only that
 * second one forces the deletion. The remote branch is deleted only once
 * the local one is; if it then fails, the toast says the local one went.
 */
export function DeleteBranchDialogs({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<DeleteTarget>>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const [unmerged, setUnmerged] = useState<Unmerged | null>(null)

  const close = () => {
    setUnmerged(null)
    dialog.close()
  }

  const showDeleted = ({ local, remote }: DeletedBranches) => {
    toast.success(
      remote === null
        ? t("delete.done", { branch: local })
        : t("deleteBoth.done", {
            branch: local,
            remote: remoteBranchLabel(remote),
          })
    )
  }

  const showFailure = async (error: DeleteBranchesFailure) => {
    if (error.kind === "remote") {
      close()
      const reason = remoteDeletionText(error.error, error.remote, t)
      toastFailure(
        t("deleteBoth.partial", {
          branch: error.local,
          remote: remoteBranchLabel(error.remote),
          reason: reason.message,
        }),
        reason.details
      )
      await reload()
      return
    }
    const local = error.error
    switch (local.kind) {
      case "not-fully-merged":
        setUnmerged({ details: local.details })
        return
      case "current-branch":
        close()
        toastFailure(t("delete.current"), null)
        return
      case "checked-out-elsewhere": {
        const name = dialog.request?.subject.branch ?? ""
        close()
        toastFailure(
          local.worktree === null
            ? t("delete.checkedOutElsewhere", { branch: name })
            : t("delete.checkedOutIn", {
                branch: name,
                worktree: local.worktree,
              }),
          local.details
        )
        return
      }
      default:
        return assertNever(local)
    }
  }

  const remove = useMutation({
    mutationFn: (force: boolean) => {
      if (dialog.request === null) {
        throw new Error("A deletion needs a branch")
      }
      const { repository, subject } = dialog.request
      return deleteBranches(branches, repository, {
        name: subject.branch,
        force,
        remote: subject.remote,
      })
    },
    onSuccess: async (outcome) => {
      if (!outcome.ok) {
        await showFailure(outcome.error)
        return
      }
      close()
      showDeleted(outcome.value)
      await reload()
    },
    onError: (error) => {
      close()
      toastGatewayError(error)
    },
  })

  const target = dialog.request?.subject
  const branch = target?.branch ?? ""
  const remote =
    target?.remote == null ? null : remoteBranchLabel(target.remote)
  const keepOpen = (open: boolean) => {
    if (!open && !remove.isPending) {
      close()
    }
  }
  const running = remove.isPending && <Spinner aria-hidden />

  return (
    <>
      <AlertDialog
        open={dialog.open && unmerged === null}
        onOpenChange={keepOpen}
      >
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
            <AlertDialogCancel disabled={remove.isPending}>
              {t("delete.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                remove.mutate(false)
              }}
            >
              {running}
              {t("delete.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={dialog.open && unmerged !== null}
        onOpenChange={keepOpen}
      >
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
          {unmerged?.details != null && (
            <GitDetails details={unmerged.details} />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t("delete.keep")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                remove.mutate(true)
              }}
            >
              {running}
              {t("delete.force")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
