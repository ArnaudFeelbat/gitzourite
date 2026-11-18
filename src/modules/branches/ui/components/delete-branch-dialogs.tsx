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

import type { LocalBranch } from "../../domain/branch"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { GitDetails } from "./git-details"
import { toastFailure, toastGatewayError } from "./outcome-toasts"

/** Git refused `-d`: the next confirmation is for `-D`, with git's words. */
interface Unmerged {
  readonly details: string | null
}

/**
 * Deleting a local branch: a confirmation naming it, then, when git says it
 * is not merged, a second one saying its commits may be lost. Only that
 * second one forces the deletion.
 */
export function DeleteBranchDialogs({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<LocalBranch>>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const [unmerged, setUnmerged] = useState<Unmerged | null>(null)

  const close = () => {
    setUnmerged(null)
    dialog.close()
  }

  const remove = useMutation({
    mutationFn: (force: boolean) => {
      if (dialog.request === null) {
        throw new Error("A deletion needs a branch")
      }
      const { repository, subject } = dialog.request
      return branches.operations.delete(repository, {
        name: subject.name,
        force,
      })
    },
    onSuccess: async (outcome) => {
      if (outcome.ok) {
        close()
        toast.success(t("delete.done", { branch: outcome.value }))
        await reload()
        return
      }
      const { error } = outcome
      switch (error.kind) {
        case "not-fully-merged":
          setUnmerged({ details: error.details })
          return
        case "current-branch":
          close()
          toastFailure(t("delete.current"), null)
          return
        default:
          return assertNever(error)
      }
    },
    onError: (error) => {
      close()
      toastGatewayError(error)
    },
  })

  const branch = dialog.request?.subject.name ?? ""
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
            <AlertDialogTitle>{t("delete.title", { branch })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("delete.description", { branch })}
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
              {t("delete.unmergedDescription", { branch })}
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
