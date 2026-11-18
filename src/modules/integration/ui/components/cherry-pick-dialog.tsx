import { useMutation } from "@tanstack/react-query"
import type { TFunction } from "i18next"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import type { BranchName } from "@/modules/branches"
import { shortSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { assertNever, type Result } from "@/shared/domain"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
import { Button } from "@/shared/ui/components/ui/button"
import { Checkbox } from "@/shared/ui/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/shared/ui/components/ui/field"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  chronologicalOrder,
  type CherryPickCandidate,
} from "../../domain/cherry-pick"
import type {
  CherryPickFailure,
  IntegrationOutcome,
} from "../../domain/outcome"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { intoLabel } from "./current-branch"
import { toastFailure, toastGatewayError } from "./outcome-toasts"

type Translate = TFunction<"integration">

/** A commit to cherry-pick, as the dialog lists it. */
export interface PickedCommit extends CherryPickCandidate {
  readonly subject: string
}

/** What the cherry-pick dialog was opened for. */
export interface CherryPickSelection {
  /** In any order: the dialog lists them as git will apply them. */
  readonly commits: readonly PickedCommit[]
  /** HEAD's branch when the dialog opened; null on a detached HEAD. */
  readonly into: BranchName | null
}

/** A cherry-pick as sent. */
interface CherryPickOrder {
  readonly repository: RepositoryPath
  readonly commits: readonly PickedCommit[]
  readonly into: BranchName | null
  readonly recordOrigin: boolean
}

/**
 * Applies the commits selected in the graph onto HEAD, listed oldest
 * first as git applies them, with `-x` on request. While git runs, the
 * dialog can be neither sent again nor closed; then a toast says how it
 * went.
 */
export function CherryPickDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<CherryPickSelection>>
}) {
  const { t } = useTranslation("integration")
  const { integration } = useContainer()
  const reload = useReloadRepository()
  const cherryPick = useMutation({
    mutationFn: ({ repository, commits, recordOrigin }: CherryPickOrder) =>
      integration.cherryPicker.cherryPick(repository, {
        commits: commits.map(({ sha }) => sha),
        recordOrigin,
      }),
    onSuccess: async (outcome, order) => {
      dialog.close()
      showCherryPickOutcome(outcome, order, t)
      if (outcome.ok) {
        await reload()
      }
    },
    onError: (error) => {
      dialog.close()
      toastGatewayError(error)
    },
  })

  const { request } = dialog
  return (
    <Dialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !cherryPick.isPending) {
          dialog.close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        {request !== null && (
          // Mounted with the dialog, so each opening starts afresh.
          <CherryPickForm
            selection={request.subject}
            running={cherryPick.isPending}
            onCancel={dialog.close}
            onSubmit={(recordOrigin) => {
              if (!cherryPick.isPending) {
                cherryPick.mutate({
                  repository: request.repository,
                  ...request.subject,
                  recordOrigin,
                })
              }
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface CherryPickFormProps {
  readonly selection: CherryPickSelection
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (recordOrigin: boolean) => void
}

function CherryPickForm({
  selection,
  running,
  onCancel,
  onSubmit,
}: CherryPickFormProps) {
  const { t } = useTranslation("integration")
  const listId = useId()
  const originId = useId()
  const originHintId = useId()
  const [recordOrigin, setRecordOrigin] = useState(false)
  const ordered = chronologicalOrder(selection.commits)
  const into = intoLabel(selection.into)
  const count = ordered.length

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(recordOrigin)
      }}
    >
      <DialogHeader>
        <DialogTitle className="break-words">
          {t("cherryPick.title", { count, into })}
        </DialogTitle>
        <DialogDescription>{t("cherryPick.description")}</DialogDescription>
      </DialogHeader>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p id={listId} className="text-sm font-medium">
          {t("cherryPick.order")}
        </p>
        <ol
          aria-labelledby={listId}
          className="flex max-h-60 min-w-0 flex-col gap-1 overflow-y-auto rounded-lg border p-2 text-sm"
        >
          {ordered.map(({ sha, subject }) => (
            <li key={sha} className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {shortSha(sha)}
              </span>
              <TruncatedText text={subject} />
            </li>
          ))}
        </ol>
      </div>
      <Field orientation="horizontal" data-disabled={running}>
        <Checkbox
          id={originId}
          checked={recordOrigin}
          disabled={running}
          aria-describedby={originHintId}
          onCheckedChange={(checked) => {
            setRecordOrigin(checked)
          }}
        />
        <FieldContent>
          <FieldLabel htmlFor={originId}>
            {t("cherryPick.recordOrigin")}
          </FieldLabel>
          <FieldDescription id={originHintId}>
            {t("cherryPick.recordOriginHint")}
          </FieldDescription>
        </FieldContent>
      </Field>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {t("cherryPick.consequence", { count, into })}
      </p>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("cherryPick.cancel")}
        </Button>
        <Button type="submit" disabled={running} focusableWhenDisabled>
          {running && <Spinner aria-hidden />}
          {running ? t("cherryPick.submitting") : t("cherryPick.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Says in a toast how the cherry-pick went. */
function showCherryPickOutcome(
  outcome: Result<IntegrationOutcome, CherryPickFailure>,
  { commits, into: target }: CherryPickOrder,
  t: Translate
): void {
  const into = intoLabel(target)
  const count = commits.length
  if (!outcome.ok) {
    toastFailure(
      cherryPickFailureText(outcome.error, count, into, t),
      outcome.error.details
    )
    return
  }
  const { value } = outcome
  switch (value.kind) {
    case "done":
      toast.success(t("cherryPick.outcome.done", { count, into }))
      return
    case "up-to-date":
      toast.info(t("cherryPick.outcome.upToDate", { count, into }))
      return
    case "conflicted":
      toast.warning(
        t("cherryPick.outcome.conflicted", { count: value.conflicts.length })
      )
      return
    default:
      return assertNever(value)
  }
}

function cherryPickFailureText(
  failure: CherryPickFailure,
  count: number,
  into: string,
  t: Translate
): string {
  switch (failure.kind) {
    case "would-overwrite":
      return t("cherryPick.failure.wouldOverwrite")
    case "nothing-to-commit":
      return t("cherryPick.outcome.upToDate", { count, into })
    case "operation-in-progress":
      return t("failure.operationInProgress")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    default:
      return assertNever(failure)
  }
}
