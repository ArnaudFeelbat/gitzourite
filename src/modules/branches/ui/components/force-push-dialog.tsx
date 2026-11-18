import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import type { CommitSha } from "@/modules/history"
import { shortSha, type RepositoryPath } from "@/modules/repositories"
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

import { remoteBranchLabel } from "../../domain/branch"
import type { BranchName } from "../../domain/branch-name"
import type { DialogRequest } from "../hooks/use-dialog-request"
import { GitDetails } from "./git-details"
import { toastFailure, toastGatewayError } from "./outcome-toasts"

/** A rejected push, and what forcing it would replace. */
export interface ForcePushOffer {
  readonly repository: RepositoryPath
  readonly branch: BranchName
  readonly remote: string
  readonly remoteBranch: BranchName
  /** The remote branch's tip as last fetched: the lease. */
  readonly expected: CommitSha
  /** Why git rejected the push. */
  readonly details: string | null
}

/**
 * After a rejected push: replaces the remote branch with the local one,
 * provided the remote branch is still where it was last fetched
 * (`--force-with-lease`). Never offered for main or master.
 */
export function ForcePushDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<ForcePushOffer>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()

  const force = useMutation({
    mutationFn: (offer: ForcePushOffer) =>
      branches.remotes.forcePush(offer.repository, {
        name: offer.branch,
        expected: offer.expected,
      }),
    onSuccess: async (outcome, offer) => {
      dialog.close()
      if (outcome.ok) {
        toast.success(
          t("forcePush.done", {
            branch: offer.branch,
            destination: remoteBranchLabel({
              remote: outcome.value.remote,
              name: outcome.value.branch,
            }),
          })
        )
        await reload()
        return
      }
      const { error } = outcome
      switch (error.kind) {
        case "rejected":
          toastFailure(t("forcePush.stale"), error.details)
          return
        case "protected-branch":
          toastFailure(
            t("push.rejectedProtected", { branch: offer.branch }),
            null
          )
          return
        case "no-remote":
          toastFailure(t("push.noRemote"), null)
          return
        case "auth-failed":
          toastFailure(t("remote.authFailed"), error.details)
          return
        case "network":
          toastFailure(t("remote.network"), error.details)
          return
        default:
          return assertNever(error)
      }
    },
    onError: (error) => {
      dialog.close()
      toastGatewayError(error)
    },
  })

  const offer = dialog.request
  const destination =
    offer === null
      ? ""
      : remoteBranchLabel({ remote: offer.remote, name: offer.remoteBranch })

  return (
    <AlertDialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !force.isPending) {
          dialog.close()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("forcePush.title", { branch: offer?.branch ?? "" })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("forcePush.description", {
              branch: offer?.branch ?? "",
              destination,
              sha: offer === null ? "" : shortSha(offer.expected),
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {offer?.details != null && <GitDetails details={offer.details} />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={force.isPending}>
            {t("forcePush.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={force.isPending || offer === null}
            onClick={() => {
              if (offer !== null) {
                force.mutate(offer)
              }
            }}
          >
            {force.isPending && <Spinner aria-hidden />}
            {t("forcePush.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
