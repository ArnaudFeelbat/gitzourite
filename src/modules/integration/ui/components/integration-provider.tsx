import { useMutation } from "@tanstack/react-query"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import { remoteBranchLabel, type BranchName } from "@/modules/branches"
import { shortSha, useSelectPinnedRow, type CommitSha } from "@/modules/history"
import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"
import { WIP_ROW } from "@/modules/working-copy"
import { assertNever } from "@/shared/domain"
import {
  CurrentBranchPullContext,
  type CurrentBranchPull,
} from "@/shared/ui/hooks/use-current-branch-pull"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  DEFAULT_PULL_MODE,
  type PullIntoRequest,
  type PullMode,
} from "../../domain/pull"
import {
  IntegrationActionsContext,
  type IntegrationActions,
  type PullIntoStart,
} from "../hooks/use-integration-actions"
import {
  useDialogRequest,
  type OnRepository,
} from "../hooks/use-dialog-request"
import { usePullCurrent } from "../hooks/use-pull-current"
import { useCommitRebase } from "../hooks/use-commit-rebase"
import { useResolution } from "../hooks/use-resolution"
import { AbortDialog, type AbortSubject } from "./abort-dialog"
import {
  CherryPickDialog,
  type CherryPickSelection,
} from "./cherry-pick-dialog"
import { currentBranchOf, intoLabel } from "./current-branch"
import { MergeDialog, type MergeRequest } from "./merge-dialog"
import { toastGatewayError } from "./outcome-toasts"
import { PullIntoDialog } from "./pull-into-dialog"
import { RebaseConfirmDialog } from "./rebase-confirm-dialog"
import { showPullOutcome, type PullEnds } from "./pull-outcome"
import { showRevertOutcome } from "./revert-outcome"
import { RewordDialog, type RewordSubject } from "./reword-dialog"

/** A pull as sent: of the branch checked out, or into a named branch. */
type PullOrder = {
  readonly repository: RepositoryPath
  readonly ends: PullEnds
} & (
  | { readonly kind: "current"; readonly mode: PullMode }
  | { readonly kind: "into"; readonly request: PullIntoRequest }
)

/** A revert as sent, with HEAD's branch then, for its toast. */
interface RevertOrder {
  readonly repository: RepositoryPath
  readonly commit: CommitSha
  readonly into: BranchName | null
}

/**
 * The integration's operations on the repository shown, for the branch
 * and commit menus, the toolbar, the conflicts' banner and section and the
 * palette alike, and the dialogs they open. Each says how it went in a
 * toast, and reads the repository again in every module once it changed
 * it.
 */
export function IntegrationProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { t } = useTranslation("integration")
  const { integration } = useContainer()
  const repository = useActiveRepository()
  const reload = useReloadRepository()
  const current = usePullCurrent()
  const merging = useDialogRequest<OnRepository<MergeRequest>>()
  const pullingInto = useDialogRequest<OnRepository<PullIntoStart>>()
  const cherryPicking = useDialogRequest<OnRepository<CherryPickSelection>>()
  const aborting = useDialogRequest<OnRepository<AbortSubject>>()
  const rewording = useDialogRequest<OnRepository<RewordSubject>>()
  const resolution = useResolution()
  const commitRebase = useCommitRebase()
  const selectPinned = useSelectPinnedRow()
  // The toolbar's mode for the session: not kept across launches.
  const [pullMode, setPullMode] = useState<PullMode>(DEFAULT_PULL_MODE)

  const pull = useMutation({
    mutationFn: (order: PullOrder) => {
      switch (order.kind) {
        case "current":
          return integration.puller.pullCurrent(order.repository, order.mode)
        case "into":
          return integration.puller.pullInto(order.repository, order.request)
        default:
          return assertNever(order)
      }
    },
    onSuccess: async (outcome, order) => {
      pullingInto.close()
      showPullOutcome(outcome, order.ends, t)
      // Even a refused pull fetched first: the remote branches moved.
      await reload()
    },
    onError: (error) => {
      pullingInto.close()
      toastGatewayError(error)
    },
  })

  // One pull at a time: a second sent while one runs would race it on the
  // same refs.
  const sendPull = (order: PullOrder) => {
    if (!pull.isPending) {
      pull.mutate(order)
    }
  }

  const revert = useMutation({
    mutationFn: ({ repository: path, commit }: RevertOrder) =>
      integration.reverter.revert(path, commit),
    onSuccess: async (outcome, { commit, into }) => {
      showRevertOutcome(
        outcome,
        { sha: shortSha(commit), into: intoLabel(into) },
        t
      )
      if (outcome.ok) {
        await reload()
      }
    },
    onError: toastGatewayError,
  })

  const pullInto = (
    { repository: path, subject: start }: OnRepository<PullIntoStart>,
    mode: PullMode
  ) => {
    sendPull({
      kind: "into",
      repository: path,
      ends: { into: start.into, from: remoteBranchLabel(start) },
      request: { ...start, mode },
    })
  }

  const actions: IntegrationActions = {
    startMerge: (source) => {
      if (repository !== null) {
        merging.show({
          repository: repository.path,
          subject: { source, into: currentBranchOf(repository.head) },
        })
      }
    },
    pullMode,
    pull: (mode) => {
      setPullMode(mode)
      if (repository !== null && current.kind === "ready") {
        const { target } = current
        sendPull({
          kind: "current",
          repository: repository.path,
          ends: { into: target.into, from: remoteBranchLabel(target) },
          mode,
        })
      }
    },
    startPullInto: (start) => {
      if (repository === null) {
        return
      }
      const request = { repository: repository.path, subject: start }
      if (start.intoCheckedOut) {
        pullingInto.show(request)
      } else {
        pullInto(request, "fast-forward")
      }
    },
    pulling: pull.isPending,
    startCherryPick: (commits) => {
      if (repository !== null) {
        cherryPicking.show({
          repository: repository.path,
          subject: { commits, into: currentBranchOf(repository.head) },
        })
      }
    },
    revert: (commit) => {
      // One revert at a time: a second would start on top of the first.
      if (repository !== null && !revert.isPending) {
        revert.mutate({
          repository: repository.path,
          commit,
          into: currentBranchOf(repository.head),
        })
      }
    },
    reverting: revert.isPending,
    startReword: (commit) => {
      const branch =
        repository === null ? null : currentBranchOf(repository.head)
      if (repository !== null && branch !== null) {
        rewording.show({
          repository: repository.path,
          subject: { commit, branch },
        })
      }
    },
    startRebase: (action, { sha, subject }) => {
      const branch =
        repository === null ? null : currentBranchOf(repository.head)
      if (repository !== null && branch !== null) {
        commitRebase.start({
          repository: repository.path,
          subject: { action, commit: sha, subject, branch },
        })
      }
    },
    rebasing: commitRebase.running,
    showConflicts: () => {
      if (repository !== null) {
        selectPinned(repository.path, WIP_ROW)
      }
    },
    openInEditor: (path) => {
      if (repository !== null) {
        resolution.openInEditor({ repository: repository.path, path })
      }
    },
    markResolved: (path, onSettled) => {
      if (repository !== null) {
        resolution.markResolved(
          { repository: repository.path, path },
          onSettled
        )
      }
    },
    continueOperation: (operation) => {
      if (repository !== null) {
        resolution.continueOperation({
          repository: repository.path,
          operation,
        })
      }
    },
    startAbort: (operation) => {
      if (repository !== null) {
        aborting.show({
          repository: repository.path,
          subject: { operation, into: currentBranchOf(repository.head) },
        })
      }
    },
    resolving: resolution.resolving,
  }

  // The toolbar's Pull, for other modules' views.
  const currentBranchPull: CurrentBranchPull | null =
    current.kind === "ready"
      ? {
          branch: current.target.into,
          pull: () => {
            actions.pull(pullMode)
          },
          running: pull.isPending,
        }
      : null

  return (
    <IntegrationActionsContext value={actions}>
      <CurrentBranchPullContext value={currentBranchPull}>
        {children}
      </CurrentBranchPullContext>
      <MergeDialog dialog={merging} />
      <PullIntoDialog
        dialog={pullingInto}
        initialMode={pullMode}
        running={pull.isPending}
        onPull={pullInto}
      />
      <CherryPickDialog dialog={cherryPicking} />
      <RewordDialog dialog={rewording} />
      <RebaseConfirmDialog
        dialog={commitRebase.confirming}
        running={commitRebase.rebasing}
        onConfirm={commitRebase.confirm}
      />
      <AbortDialog
        dialog={aborting}
        running={resolution.resolving?.kind === "abort"}
        onAbort={({ repository: path, subject }) => {
          resolution.abort(
            { repository: path, operation: subject.operation },
            aborting.close
          )
        }}
      />
    </IntegrationActionsContext>
  )
}
