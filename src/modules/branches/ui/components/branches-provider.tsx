import { useMutation } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { useActiveRepository } from "@/modules/repositories"
import { assertNever } from "@/shared/domain"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import { remoteBranchLabel } from "../../domain/branch"
import type { CheckoutTarget } from "../../domain/operations"
import { BranchActionsContext } from "../hooks/use-branch-actions"
import { toastFailure, toastGatewayError } from "./outcome-toasts"

/**
 * The branch operations of the repository shown, for the sidebar, the
 * toolbar and the palette alike; each says how it went in a toast, and
 * reads the repository again in every module once it changed it.
 */
export function BranchesProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const repository = useActiveRepository()
  const reload = useReloadRepository()

  const checkout = useMutation({
    mutationFn: async (target: CheckoutTarget) => {
      if (repository === null) {
        throw new Error("A checkout needs a repository open")
      }
      return {
        target,
        outcome: await branches.operations.checkout(repository.path, target),
      }
    },
    onSuccess: async ({ target, outcome }) => {
      if (!outcome.ok) {
        const { error } = outcome
        switch (error.kind) {
          case "would-overwrite":
            toastFailure(t("checkout.wouldOverwrite"), error.details)
            return
          case "branch-exists":
            toastFailure(
              t("checkout.branchExists", { name: target.name }),
              error.details
            )
            return
          default:
            return assertNever(error)
        }
      }
      const { branch, created } = outcome.value
      toast.success(
        created && target.kind === "remote"
          ? t("checkout.created", {
              branch,
              upstream: remoteBranchLabel(target),
            })
          : t("checkout.done", { branch })
      )
      await reload()
    },
    onError: toastGatewayError,
  })

  return (
    <BranchActionsContext
      value={{
        checkout: (target) => {
          // A checkout running owns HEAD: a second would race it.
          if (!checkout.isPending) {
            checkout.mutate(target)
          }
        },
        checkingOut: checkout.isPending,
      }}
    >
      {children}
    </BranchActionsContext>
  )
}
