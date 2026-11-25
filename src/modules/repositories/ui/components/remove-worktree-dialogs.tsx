import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import type { Result } from "@/shared/domain"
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

import type { RemoveWorktreeFailure } from "../../application/ports/worktrees"
import { repositoriesKeys } from "../hooks/query-keys"
import { useOpenRepositories } from "../hooks/use-repository"
import type { RemoveWorktreeRequest } from "../hooks/use-start-remove-worktree"
import { toastGatewayError, useCloseRepository } from "../hooks/use-workspace"
import { GitDetails } from "./git-details"

/**
 * Which confirmation shows: the first one, the one after git refused a
 * work tree with changes, whose words come as `details`, or the one of a
 * removal forced from the start.
 */
export type RemoveWorktreeStep =
  | { readonly kind: "closed" }
  | { readonly kind: "confirm" }
  | { readonly kind: "dirty"; readonly details: string | null }
  | { readonly kind: "force" }

interface RemoveWorktreeDialogsProps {
  readonly step: RemoveWorktreeStep
  /** Kept once the dialogs close, so their text stays while they animate out. */
  readonly request: RemoveWorktreeRequest | null
  readonly onStep: (step: RemoveWorktreeStep) => void
}

/**
 * Removing a linked work tree: a confirmation naming its folder (and the
 * branch to delete after, when asked), then, when git refuses a work tree
 * with changes, a second one saying they will be lost. Only that second
 * one forces, or the confirmation of a removal asked forced, which says
 * the same from the start. Once it is gone, its tab closes if open, and
 * what was asked to follow runs.
 */
export function RemoveWorktreeDialogs({
  step,
  request,
  onStep,
}: RemoveWorktreeDialogsProps) {
  const { t } = useTranslation("repositories")
  const { repositories } = useContainer()
  const queryClient = useQueryClient()
  const reload = useReloadRepository()
  const openRepositories = useOpenRepositories()
  const closeRepository = useCloseRepository()

  const close = () => {
    onStep({ kind: "closed" })
  }

  const remove = useMutation({
    mutationFn: ({
      request: { repository, worktree },
      force,
    }: {
      readonly request: RemoveWorktreeRequest
      readonly force: boolean
    }): Promise<Result<null, RemoveWorktreeFailure>> =>
      repositories.worktrees.remove({ repository, worktree, force }),
    onSuccess: async (outcome, { request: removed }) => {
      if (!outcome.ok) {
        onStep({ kind: "dirty", details: outcome.error.details })
        return
      }
      close()
      toast.success(t("removeWorktree.done", { path: removed.worktree }))
      if (openRepositories.some(({ path }) => path === removed.worktree)) {
        closeRepository(removed.worktree)
      }
      removed.afterRemoval?.()
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: repositoriesKeys.allWorktrees(),
        }),
        reload(),
      ])
    },
    onError: (error) => {
      close()
      toastGatewayError(error)
    },
  })

  const keepOpen = (open: boolean) => {
    if (!open && !remove.isPending) {
      close()
    }
  }
  const confirm = (force: boolean) => {
    if (request !== null && !remove.isPending) {
      remove.mutate({ request, force })
    }
  }
  const running = remove.isPending && <Spinner aria-hidden />
  const path = request?.worktree ?? ""
  const branch = request?.branch ?? null
  const withBranch = request?.afterRemoval != null
  const description =
    branch === null
      ? t("removeWorktree.descriptionDetached")
      : withBranch
        ? t("removeWorktree.descriptionWithBranch", { branch })
        : t("removeWorktree.description", { branch })

  return (
    <>
      <AlertDialog open={step.kind === "confirm"} onOpenChange={keepOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-all">
              {withBranch && branch !== null
                ? t("removeWorktree.titleWithBranch", { path, branch })
                : t("removeWorktree.title", { path })}
            </AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t("removeWorktree.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                confirm(false)
              }}
            >
              {running}
              {t("removeWorktree.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={step.kind === "dirty"} onOpenChange={keepOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-all">
              {t("removeWorktree.dirtyTitle", { path })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("removeWorktree.dirtyDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {step.kind === "dirty" && step.details !== null && (
            <GitDetails details={step.details} />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t("removeWorktree.keep")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                confirm(true)
              }}
            >
              {running}
              {t("removeWorktree.force")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={step.kind === "force"} onOpenChange={keepOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-all">
              {t("removeWorktree.forceTitle", { path })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("removeWorktree.forceDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t("removeWorktree.keep")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                confirm(true)
              }}
            >
              {running}
              {t("removeWorktree.forceConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
