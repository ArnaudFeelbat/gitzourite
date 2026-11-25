import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { shortSha, type CommitSha } from "@/modules/history"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"
import { assertNever } from "@/shared/domain"
import {
  BranchCheckoutContext,
  type BranchCheckoutRequest,
} from "@/shared/ui/hooks/use-branch-checkout"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  forcePushLease,
  pushDestination,
  remoteBranchLabel,
  type BranchList,
  type RemoteBranchRef,
} from "../../domain/branch"
import {
  isProtectedBranch,
  parseBranchName,
  type BranchName,
} from "../../domain/branch-name"
import type {
  CheckoutTarget,
  PushFailure,
  ResetFailure,
  ResetMode,
  ResetRequest,
} from "../../domain/operations"
import { useAutoFetch } from "../hooks/use-auto-fetch"
import {
  BranchActionsContext,
  type CreateStart,
} from "../hooks/use-branch-actions"
import { branchesKeys } from "../hooks/query-keys"
import { useBranchDeletion } from "../hooks/use-branch-deletion"
import {
  useDialogRequest,
  type OnRepository,
} from "../hooks/use-dialog-request"
import { checkoutFailureText } from "./checkout-failure-text"
import { showCheckedOut } from "./checkout-outcome"
import {
  CheckoutProgressDialog,
  type RunningCheckout,
} from "./checkout-progress-dialog"
import { CreateBranchDialog } from "./create-branch-dialog"
import { DeleteBranchDialogs } from "./delete-branch-dialogs"
import { DeleteRemoteBranchDialog } from "./delete-remote-branch-dialog"
import { ForcePushDialog, type ForcePushOffer } from "./force-push-dialog"
import { HardResetDialog } from "./hard-reset-dialog"
import { toastFailure, toastGatewayError } from "./outcome-toasts"
import { RenameBranchDialog } from "./rename-branch-dialog"
import { SetUpstreamDialog } from "./set-upstream-dialog"

/**
 * The branch operations of the repository shown, for the sidebar, the
 * toolbar and the palette alike, and the dialogs they open. Each says how
 * it went in a toast, and reads the repository again in every module once
 * it changed it.
 */
export function BranchesProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const queryClient = useQueryClient()
  const repository = useActiveRepository()
  const reload = useReloadRepository()
  const creating = useDialogRequest<OnRepository<CreateStart>>()
  const deletion = useBranchDeletion()
  const deletingRemote = useDialogRequest<OnRepository<RemoteBranchRef>>()
  const renaming = useDialogRequest<OnRepository<BranchName>>()
  const settingUpstream = useDialogRequest<OnRepository<BranchName>>()
  const forcing = useDialogRequest<ForcePushOffer>()
  const confirmingHardReset = useDialogRequest<OnRepository<ResetRequest>>()

  const checkout = useMutation({
    mutationFn: async ({
      repository: path,
      subject: target,
    }: OnRepository<CheckoutTarget>) => ({
      target,
      outcome: await branches.operations.checkout(path, target),
    }),
    onSuccess: async ({ target, outcome }) => {
      if (!outcome.ok) {
        const { error } = outcome
        toastFailure(
          error.kind === "branch-exists"
            ? t("checkout.branchExists", { name: target.name })
            : checkoutFailureText(error, t),
          error.details
        )
        return
      }
      showCheckedOut(outcome.value, target, t)
      await reload()
    },
    onError: toastGatewayError,
  })

  const checkoutCommit = useMutation({
    mutationFn: ({ repository: path, subject: sha }: OnRepository<CommitSha>) =>
      branches.operations.checkoutCommit(path, sha),
    onSuccess: async (outcome) => {
      if (!outcome.ok) {
        toastFailure(
          checkoutFailureText(outcome.error, t),
          outcome.error.details
        )
        return
      }
      toast.success(t("checkout.detached", { sha: shortSha(outcome.value) }))
      await reload()
    },
    onError: toastGatewayError,
  })
  // One checkout at a time, of a branch or a commit: both move HEAD.
  const checkingOut = checkout.isPending || checkoutCommit.isPending
  const runningCheckout = runningCheckoutOf(
    checkout.isPending ? checkout.variables : undefined,
    checkoutCommit.isPending ? checkoutCommit.variables : undefined
  )

  const showResetFailure = (branch: BranchName, error: ResetFailure) => {
    switch (error.kind) {
      case "head-moved":
        toastFailure(t("reset.headMoved", { branch }), error.details)
        return
      case "operation-in-progress":
        toastFailure(t("reset.operationInProgress"), error.details)
        return
      case "unmerged-files":
        toastFailure(t("reset.unmergedFiles"), error.details)
        return
      default:
        return assertNever(error)
    }
  }

  const reset = useMutation({
    mutationFn: ({ repository: path, subject }: OnRepository<ResetRequest>) =>
      branches.operations.reset(path, subject),
    onSuccess: async (outcome, { subject: request }) => {
      confirmingHardReset.close()
      if (!outcome.ok) {
        showResetFailure(request.branch, outcome.error)
        return
      }
      toast.success(
        t(resetDoneKey(request.mode), {
          branch: request.branch,
          sha: shortSha(outcome.value),
        })
      )
      await reload()
    },
    onError: (error) => {
      confirmingHardReset.close()
      toastGatewayError(error)
    },
  })

  /** The lease a force push of `branch` would carry, from the list shown. */
  const offerForcePush = (
    path: RepositoryPath,
    branch: BranchName,
    details: string | null
  ): boolean => {
    const list = queryClient.getQueryData<BranchList>(branchesKeys.list(path))
    const local = list?.local.find(({ name }) => name === branch)
    const expected =
      list === undefined || local === undefined
        ? null
        : forcePushLease(list, local)
    if (local === undefined || expected === null) {
      return false
    }
    const destination = pushDestination(local)
    forcing.show({
      repository: path,
      branch,
      remote: destination.remote,
      remoteBranch: destination.name,
      expected,
      details,
    })
    return true
  }

  const showPushFailure = (
    path: RepositoryPath,
    branch: BranchName,
    error: PushFailure
  ) => {
    switch (error.kind) {
      case "rejected":
        if (isProtectedBranch(branch)) {
          toastFailure(t("push.rejectedProtected", { branch }), error.details)
        } else if (!offerForcePush(path, branch, error.details)) {
          toastFailure(t("push.rejectedUnseen", { branch }), error.details)
        }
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
  }

  const push = useMutation({
    mutationFn: async ({
      repository: path,
      subject: branch,
    }: OnRepository<BranchName>) => ({
      path,
      branch,
      outcome: await branches.remotes.push(path, branch),
    }),
    onSuccess: async ({ path, branch, outcome }) => {
      if (!outcome.ok) {
        showPushFailure(path, branch, outcome.error)
        return
      }
      const pushed = outcome.value
      const destination = remoteBranchLabel({
        remote: pushed.remote,
        name: pushed.branch,
      })
      toast.success(
        pushed.upstreamSet
          ? t("push.doneUpstreamSet", { branch, destination })
          : t("push.done", { branch, destination })
      )
      await reload()
    },
    onError: toastGatewayError,
  })

  const fetch = useMutation({
    mutationFn: (path: RepositoryPath) => branches.remotes.fetch(path),
    onSuccess: async (outcome) => {
      if (!outcome.ok) {
        const { error } = outcome
        toastFailure(
          error.kind === "auth-failed"
            ? t("remote.authFailed")
            : t("remote.network"),
          error.details
        )
        return
      }
      toast.success(t("fetch.done"))
      await reload()
    },
    onError: toastGatewayError,
  })

  // The fetch that runs by itself reads the repository again once done,
  // like the fetch by hand, but says nothing either way.
  const autoFetch = useMutation({
    mutationFn: (path: RepositoryPath) => branches.remotes.fetch(path),
    onSuccess: async (outcome) => {
      if (outcome.ok) {
        await reload()
      }
    },
    // Not swallowed by mistake: no one asked for this fetch, so a failure
    // has no one to tell, and the next turn tries again.
    onError: () => undefined,
  })
  // One fetch at a time, by hand or automatic: the toolbar's Fetch shows
  // the automatic one running too.
  const fetching = fetch.isPending || autoFetch.isPending
  useAutoFetch(repository?.path ?? null, {
    fetching,
    lastStartedAt: Math.max(fetch.submittedAt, autoFetch.submittedAt),
    start: autoFetch.mutate,
  })

  // Each operation runs on the repository shown, once at a time: a second
  // one sent while it runs would race it on the same refs.
  const on = <Subject,>(
    subject: Subject,
    run: (operation: OnRepository<Subject>) => void
  ) => {
    if (repository !== null) {
      run({ repository: repository.path, subject })
    }
  }

  const checkoutBranch = (target: CheckoutTarget) => {
    if (!checkingOut) {
      on(target, checkout.mutate)
    }
  }

  return (
    <BranchActionsContext
      value={{
        checkout: checkoutBranch,
        checkoutCommit: (sha) => {
          if (!checkingOut) {
            on(sha, checkoutCommit.mutate)
          }
        },
        checkingOut,
        startCreate: (start) => {
          on(start, creating.show)
        },
        startDelete: (target) => {
          on(target, deletion.ask)
        },
        deleteConfirmed: (target) => {
          on(target, deletion.deleteConfirmed)
        },
        startDeleteRemote: (branch) => {
          on(branch, deletingRemote.show)
        },
        startRename: (branch) => {
          on(branch, renaming.show)
        },
        startSetUpstream: (branch) => {
          on(branch, settingUpstream.show)
        },
        reset: (request) => {
          if (!reset.isPending) {
            on(
              request,
              request.mode === "hard" ? confirmingHardReset.show : reset.mutate
            )
          }
        },
        resetting: reset.isPending,
        push: (branch) => {
          if (!push.isPending) {
            on(branch, push.mutate)
          }
        },
        pushing: push.isPending,
        fetch: () => {
          if (repository !== null && !fetching) {
            fetch.mutate(repository.path)
          }
        },
        fetching,
        copyName: (name) => {
          // The clipboard is the webview's, reached from the click itself:
          // WebKit allows a write only during a gesture.
          navigator.clipboard.writeText(name).then(
            () => {
              toast.success(t("copyName.done", { name }))
            },
            () => {
              toastFailure(t("copyName.failed", { name }), null)
            }
          )
        },
      }}
    >
      <BranchCheckoutContext
        value={(request) => {
          const target = requestedTarget(request)
          if (target !== null) {
            checkoutBranch(target)
          }
        }}
      >
        {children}
      </BranchCheckoutContext>
      <CheckoutProgressDialog running={runningCheckout} />
      <CreateBranchDialog dialog={creating} />
      <DeleteBranchDialogs deletion={deletion} />
      <DeleteRemoteBranchDialog dialog={deletingRemote} />
      <RenameBranchDialog dialog={renaming} />
      <SetUpstreamDialog dialog={settingUpstream} />
      <ForcePushDialog dialog={forcing} />
      <HardResetDialog
        dialog={confirmingHardReset}
        resetting={reset.isPending}
        onConfirm={(request) => {
          reset.mutate(request)
        }}
      />
    </BranchActionsContext>
  )
}

/**
 * What another module's checkout request switches to; null for a name git
 * refuses, which no branch it showed can have.
 */
function requestedTarget(
  request: BranchCheckoutRequest
): CheckoutTarget | null {
  const name = parseBranchName(request.name)
  if (name === null) {
    return null
  }
  return request.kind === "local"
    ? { kind: "local", name }
    : { kind: "remote", remote: request.remote, name }
}

/** The checkout running, of a branch or a commit; null when none runs. */
function runningCheckoutOf(
  branch: OnRepository<CheckoutTarget> | undefined,
  commit: OnRepository<CommitSha> | undefined
): RunningCheckout | null {
  if (branch !== undefined) {
    return { kind: "branch", target: branch.subject }
  }
  if (commit !== undefined) {
    return { kind: "commit", sha: commit.subject }
  }
  return null
}

/** The toast after a reset: what became of the changes it took off. */
function resetDoneKey(
  mode: ResetMode
): "reset.doneSoft" | "reset.doneMixed" | "reset.done" {
  switch (mode) {
    case "soft":
      return "reset.doneSoft"
    case "mixed":
      return "reset.doneMixed"
    case "hard":
      return "reset.done"
    default:
      return assertNever(mode)
  }
}
