import { useMutation } from "@tanstack/react-query"
import { useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { useSelectCommit } from "@/modules/history"
import {
  shortSha,
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"
import { assertNever } from "@/shared/domain"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import type { CommitFailure, CommitRequest } from "../../domain/commit"
import { EMPTY_DRAFT, type CommitDraft } from "../../domain/commit-draft"
import type { FileChange } from "../../domain/working-copy-status"
import { CommitActionsContext } from "../hooks/use-commit-actions"
import { useInvalidateWorkingCopy } from "../hooks/use-working-copy"
import {
  StagingActionsContext,
  type StagingOperation,
} from "../hooks/use-staging-actions"
import { toastFailure, toastGatewayError } from "./outcome-toasts"
import { RepositoryWatchers } from "./repository-watchers"

interface StagingRequest {
  readonly repository: RepositoryPath
  readonly operation: StagingOperation
  /** The change a one-file operation moves. */
  readonly change: FileChange | null
}

interface CommitOrder {
  readonly repository: RepositoryPath
  readonly request: CommitRequest
  readonly cleanAfter: boolean
}

/**
 * The working copy's operations on the repository shown, for the staging
 * panel and the palette alike, and the commit form's drafts. Staging only
 * changes the working copy, so only it is read again; a commit reads the
 * whole repository again, in every module, as a change made outside the
 * app does once the watcher reports it.
 */
export function WorkingCopyProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { t } = useTranslation("workingCopy")
  const { workingCopy } = useContainer()
  const repository = useActiveRepository()
  const invalidate = useInvalidateWorkingCopy()
  const reload = useReloadRepository()
  const selectCommit = useSelectCommit()
  const [drafts, setDrafts] = useState<
    ReadonlyMap<RepositoryPath, CommitDraft>
  >(new Map())
  const summaryField = useRef<HTMLInputElement>(null)
  const focusRequested = useRef(false)

  const setDraft = (path: RepositoryPath, draft: CommitDraft) => {
    setDrafts((current) => new Map(current).set(path, draft))
  }

  const staging = useMutation({
    mutationFn: ({ repository: path, operation, change }: StagingRequest) => {
      const port = workingCopy.workingCopy
      switch (operation.kind) {
        case "stage":
          return change === null ? Promise.resolve() : port.stage(path, change)
        case "unstage":
          return change === null
            ? Promise.resolve()
            : port.unstage(path, change)
        case "stage-all":
          return port.stageAll(path)
        case "unstage-all":
          return port.unstageAll(path)
        default:
          return assertNever(operation)
      }
    },
    onError: toastGatewayError,
    // Read again either way: a failure may have staged part of it.
    onSettled: (_outcome, _error, { repository: path }) => invalidate(path),
  })

  const showCommitFailure = (failure: CommitFailure) => {
    switch (failure.kind) {
      case "nothing-to-commit":
      case "nothing-to-amend":
      case "unmerged-files":
        toastFailure(t(`commit.failed.${failure.kind}`), null)
        return
      case "hook-failed":
      case "identity-unknown":
        toastFailure(t(`commit.failed.${failure.kind}`), failure.details)
        return
      default:
        assertNever(failure)
    }
  }

  const commit = useMutation({
    mutationFn: async ({ repository: path, request }: CommitOrder) =>
      workingCopy.committer.commit(path, request),
    onSuccess: async (outcome, { repository: path, request, cleanAfter }) => {
      if (!outcome.ok) {
        showCommitFailure(outcome.error)
        return
      }
      const sha = shortSha(outcome.value.sha)
      setDraft(path, EMPTY_DRAFT)
      toast.success(
        request.amend ? t("commit.amended", { sha }) : t("commit.done", { sha })
      )
      await reload()
      if (cleanAfter) {
        selectCommit(path, outcome.value.sha)
      }
    },
    onError: toastGatewayError,
  })

  // One at a time, on the repository shown.
  const run = (operation: StagingOperation, change: FileChange | null) => {
    if (repository !== null && !staging.isPending) {
      staging.mutate({ repository: repository.path, operation, change })
    }
  }

  return (
    <StagingActionsContext
      value={{
        stage: (change) => {
          run({ kind: "stage", path: change.path }, change)
        },
        unstage: (change) => {
          run({ kind: "unstage", path: change.path }, change)
        },
        stageAll: () => {
          run({ kind: "stage-all" }, null)
        },
        unstageAll: () => {
          run({ kind: "unstage-all" }, null)
        },
        running: staging.isPending ? staging.variables.operation : null,
      }}
    >
      <CommitActionsContext
        value={{
          draftOf: (path) => drafts.get(path) ?? EMPTY_DRAFT,
          setDraft,
          commit: (path, request, cleanAfter) => {
            if (!commit.isPending) {
              commit.mutate({ repository: path, request, cleanAfter })
            }
          },
          committing: commit.isPending,
          summaryField,
          focusSummary: () => {
            focusRequested.current = true
            // The palette gives focus back as it closes; the field takes it
            // once the dialog is gone, or when the form mounts.
            requestAnimationFrame(() => {
              if (summaryField.current !== null) {
                focusRequested.current = false
                summaryField.current.focus()
              }
            })
          },
          takeFocusRequest: () => {
            const requested = focusRequested.current
            focusRequested.current = false
            return requested
          },
        }}
      >
        {children}
        <RepositoryWatchers />
      </CommitActionsContext>
    </StagingActionsContext>
  )
}
