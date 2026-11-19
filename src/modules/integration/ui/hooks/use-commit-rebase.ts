import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import type { BranchName } from "@/modules/branches"
import { shortSha, type CommitSha } from "@/modules/history"
import { assertNever } from "@/shared/domain"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import { toastFailure, toastGatewayError } from "../components/outcome-toasts"
import {
  rebaseFailureText,
  showRebaseOutcome,
  type RebaseAction,
  type RebaseEnds,
} from "../components/rebase-text"
import {
  useDialogRequest,
  type DialogRequest,
  type OnRepository,
} from "./use-dialog-request"

/** A commit of the branch checked out to drop or move, as the menu asks. */
interface RebaseStart {
  readonly action: RebaseAction
  readonly commit: CommitSha
  readonly subject: string
  /** The branch checked out when it was asked. */
  readonly branch: BranchName
}

/** A drop or a move once git said the commit may be rewritten. */
export interface RebaseSubject extends RebaseStart {
  /** A remote branch holds the commit: publishing needs a force push. */
  readonly pushed: boolean
}

interface CommitRebase {
  /**
   * Asks git whether the commit may be rewritten, and whether a remote
   * branch holds it: a refusal is a toast; a drop, or a move of a pushed
   * commit, asks to confirm; a move of a commit no remote holds runs at
   * once, since nothing is lost that cannot be moved back.
   */
  readonly start: (request: OnRepository<RebaseStart>) => void
  /** Asking git or rebasing: one rewrite at a time. */
  readonly running: boolean
  readonly confirming: DialogRequest<OnRepository<RebaseSubject>>
  /** Rebasing, once confirmed. */
  readonly rebasing: boolean
  readonly confirm: (request: OnRepository<RebaseSubject>) => void
}

export function rebaseEndsOf({
  commit,
  subject,
  branch,
}: RebaseStart): RebaseEnds {
  return { sha: shortSha(commit), subject, branch }
}

/**
 * Drops a commit of the branch checked out, or moves it below its parent,
 * from the graph's menu. Each says how it went in a toast; once the
 * branch moved, or the rebase stopped on conflicts, every module reads the
 * repository again.
 */
export function useCommitRebase(): CommitRebase {
  const { t } = useTranslation("integration")
  const { integration } = useContainer()
  const reload = useReloadRepository()
  const confirming = useDialogRequest<OnRepository<RebaseSubject>>()

  const rebase = useMutation({
    mutationFn: ({ repository, subject }: OnRepository<RebaseSubject>) => {
      const request = { branch: subject.branch, commit: subject.commit }
      switch (subject.action) {
        case "drop":
          return integration.historyRewriter.drop(repository, request)
        case "move-down":
          return integration.historyRewriter.moveDown(repository, request)
        default:
          return assertNever(subject.action)
      }
    },
    onSuccess: async (outcome, { subject }) => {
      confirming.close()
      showRebaseOutcome(outcome, subject.action, rebaseEndsOf(subject), t)
      if (outcome.ok) {
        await reload()
      }
    },
    onError: (error) => {
      confirming.close()
      toastGatewayError(error)
    },
  })

  const inspect = useMutation({
    mutationFn: ({ repository, subject }: OnRepository<RebaseStart>) =>
      integration.historyRewriter.rewriteTarget(repository, subject.commit),
    onSuccess: (target, { repository, subject }) => {
      if (!target.ok) {
        toastFailure(
          rebaseFailureText(target.error, rebaseEndsOf(subject), t),
          target.error.details
        )
        return
      }
      const request = {
        repository,
        subject: { ...subject, pushed: target.value.pushed },
      }
      if (subject.action === "drop" || target.value.pushed) {
        confirming.show(request)
      } else {
        rebase.mutate(request)
      }
    },
    onError: toastGatewayError,
  })

  const running = inspect.isPending || rebase.isPending
  return {
    start: (request) => {
      if (!running) {
        inspect.mutate(request)
      }
    },
    running,
    confirming,
    rebasing: rebase.isPending,
    confirm: (request) => {
      if (!rebase.isPending) {
        rebase.mutate(request)
      }
    },
  }
}
