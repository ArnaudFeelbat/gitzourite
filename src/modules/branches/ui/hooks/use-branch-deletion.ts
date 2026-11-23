import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { assertNever } from "@/shared/domain"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  deleteBranches,
  type DeleteBranchesFailure,
  type DeletedBranches,
} from "../../application/use-cases/delete-branches"
import { remoteBranchLabel } from "../../domain/branch"
import { toastFailure, toastGatewayError } from "../components/outcome-toasts"
import { remoteDeletionText } from "../components/remote-deletion-text"
import type { DeleteTarget } from "./use-branch-actions"
import type { OnRepository } from "./use-dialog-request"

/**
 * Which confirmation of a deletion shows: none, the first one, or the one
 * after git refused `-d` on a branch not merged, with git's words.
 */
type DeletionStep =
  | { readonly kind: "closed" }
  | { readonly kind: "confirm" }
  | { readonly kind: "unmerged"; readonly details: string | null }

/** A local branch's deletion, from its confirmations to git's answer. */
export interface BranchDeletion {
  readonly step: DeletionStep
  /**
   * Kept once the dialogs close, so their text stays while they animate
   * out. Null only before the first deletion.
   */
  readonly request: OnRepository<DeleteTarget> | null
  readonly running: boolean
  /** Opens the first confirmation. */
  readonly ask: (request: OnRepository<DeleteTarget>) => void
  /**
   * Deletes at once with `-d`, as if the first confirmation were given;
   * a branch not merged still opens the second one.
   */
  readonly deleteConfirmed: (request: OnRepository<DeleteTarget>) => void
  /** Runs the deletion asked: `-d`, or `-D` once `force`. */
  readonly confirm: (force: boolean) => void
  readonly close: () => void
}

/**
 * Deleting a local branch, and its remote branch too when asked. The
 * remote branch is deleted only once the local one is; if it then fails,
 * the toast says the local one went.
 */
export function useBranchDeletion(): BranchDeletion {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const [state, setState] = useState<{
    readonly step: DeletionStep
    readonly request: OnRepository<DeleteTarget> | null
  }>({ step: { kind: "closed" }, request: null })

  const close = () => {
    setState((current) => ({ ...current, step: { kind: "closed" } }))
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

  const showFailure = async (
    request: OnRepository<DeleteTarget>,
    error: DeleteBranchesFailure
  ) => {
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
        setState({
          request,
          step: { kind: "unmerged", details: local.details },
        })
        return
      case "current-branch":
        close()
        toastFailure(t("delete.current"), null)
        return
      case "checked-out-elsewhere": {
        const name = request.subject.branch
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
    mutationFn: ({
      request: { repository, subject },
      force,
    }: {
      readonly request: OnRepository<DeleteTarget>
      readonly force: boolean
    }) =>
      deleteBranches(branches, repository, {
        name: subject.branch,
        force,
        remote: subject.remote,
      }),
    onSuccess: async (outcome, { request }) => {
      if (!outcome.ok) {
        await showFailure(request, outcome.error)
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

  return {
    ...state,
    running: remove.isPending,
    ask: (request) => {
      setState({ step: { kind: "confirm" }, request })
    },
    deleteConfirmed: (request) => {
      if (!remove.isPending) {
        // No dialog while `-d` runs: only a refusal has a question to ask.
        setState({ step: { kind: "closed" }, request })
        remove.mutate({ request, force: false })
      }
    },
    confirm: (force) => {
      if (state.request !== null && !remove.isPending) {
        remove.mutate({ request: state.request, force })
      }
    },
    close: () => {
      if (!remove.isPending) {
        close()
      }
    },
  }
}
