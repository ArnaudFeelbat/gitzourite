import { useMutation } from "@tanstack/react-query"
import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react"
import { useId, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import type { BranchName } from "@/modules/branches"
import { shortSha, type CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import {
  messageFields,
  parseCommitMessage,
  type CommitMessage,
} from "@/modules/working-copy"
import { Alert, AlertDescription } from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/ui/dialog"
import { Field, FieldLabel } from "@/shared/ui/components/ui/field"
import { Input } from "@/shared/ui/components/ui/input"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { Textarea } from "@/shared/ui/components/ui/textarea"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  rewordBlocker,
  type RewriteTarget,
  type RewriteRefusal,
} from "../../domain/rewriting"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { useRewriteTarget } from "../hooks/use-integration"
import { GitDetails } from "./git-details"
import { toastFailure, toastGatewayError } from "./outcome-toasts"
import { rewordFailureText, type RewordEnds } from "./reword-text"

/** What the reword dialog was opened for. */
export interface RewordSubject {
  readonly commit: CommitSha
  /** The branch checked out when the dialog opened. */
  readonly branch: BranchName
}

/** A reword as sent. */
interface RewordOrder {
  readonly repository: RepositoryPath
  readonly subject: RewordSubject
  readonly message: CommitMessage
}

function endsOf({ commit, branch }: RewordSubject): RewordEnds {
  return { sha: shortSha(commit), branch }
}

/**
 * Edits the message of a commit of the branch checked out, read from git
 * when the dialog opens, which also says whether the commit may be
 * rewritten and whether a remote branch holds it. While git runs, the
 * dialog can be neither sent again nor closed; then a toast says how it
 * went and every module reads the repository again.
 */
export function RewordDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<RewordSubject>>
}) {
  const { t } = useTranslation("integration")
  const { integration } = useContainer()
  const reload = useReloadRepository()
  const reword = useMutation({
    mutationFn: ({ repository, subject, message }: RewordOrder) =>
      integration.historyRewriter.reword(repository, {
        branch: subject.branch,
        commit: subject.commit,
        message,
      }),
    onSuccess: async (outcome, { subject }) => {
      dialog.close()
      const ends = endsOf(subject)
      if (!outcome.ok) {
        toastFailure(
          rewordFailureText(outcome.error, ends, t),
          outcome.error.details
        )
        return
      }
      toast.success(t("reword.done", { ...ends }))
      await reload()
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
        if (!open && !reword.isPending) {
          dialog.close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        {request !== null && (
          // Mounted with the dialog, so each opening reads the commit afresh.
          <RewordContent
            request={request}
            running={reword.isPending}
            onCancel={dialog.close}
            onSubmit={(message) => {
              if (!reword.isPending) {
                reword.mutate({ ...request, message })
              }
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface RewordContentProps {
  readonly request: OnRepository<RewordSubject>
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (message: CommitMessage) => void
}

/** The title, then the commit as read: loading, failed, refused or ready. */
function RewordContent({
  request,
  running,
  onCancel,
  onSubmit,
}: RewordContentProps) {
  const { t } = useTranslation("integration")
  const { repository, subject } = request
  const target = useRewriteTarget(repository, subject.commit)
  const ends = endsOf(subject)
  const header = (
    <DialogHeader>
      <DialogTitle className="break-words">
        {t("reword.title", { ...ends })}
      </DialogTitle>
      <DialogDescription>
        {t("reword.description", { ...ends })}
      </DialogDescription>
    </DialogHeader>
  )

  if (target.isPending) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {header}
        <div aria-label={t("reword.reading")} className="flex flex-col gap-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <CloseFooter onClose={onCancel} label={t("reword.cancel")} />
      </div>
    )
  }
  if (target.isError) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {header}
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">
            {t("reword.readFailed")}
          </p>
          {target.error.details !== null && (
            <GitDetails details={target.error.details} />
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void target.refetch()
            }}
          >
            {t("reword.retry")}
          </Button>
        </div>
        <CloseFooter onClose={onCancel} label={t("reword.close")} />
      </div>
    )
  }
  if (!target.data.ok) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {header}
        <RefusalAlert refusal={target.data.error} ends={ends} />
        <CloseFooter onClose={onCancel} label={t("reword.close")} />
      </div>
    )
  }
  return (
    <RewordForm
      header={header}
      target={target.data.value}
      branch={subject.branch}
      running={running}
      onCancel={onCancel}
      onSubmit={onSubmit}
    />
  )
}

function RefusalAlert({
  refusal,
  ends,
}: {
  readonly refusal: RewriteRefusal
  readonly ends: RewordEnds
}) {
  const { t } = useTranslation("integration")
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertDescription className="flex flex-col items-start gap-1">
        <p>{rewordFailureText(refusal, ends, t)}</p>
        {refusal.details !== null && <GitDetails details={refusal.details} />}
      </AlertDescription>
    </Alert>
  )
}

function CloseFooter({
  label,
  onClose,
}: {
  readonly label: string
  readonly onClose: () => void
}) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        {label}
      </Button>
    </DialogFooter>
  )
}

interface RewordFormProps {
  readonly header: ReactNode
  readonly target: RewriteTarget
  readonly branch: BranchName
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (message: CommitMessage) => void
}

/**
 * The message's summary and description, filled with the commit's own;
 * Save stays disabled, saying why, while the summary is blank or the
 * message unchanged.
 */
function RewordForm({
  header,
  target,
  branch,
  running,
  onCancel,
  onSubmit,
}: RewordFormProps) {
  const { t } = useTranslation("integration")
  const summaryId = useId()
  const descriptionId = useId()
  const reasonId = useId()
  // The fields start from the commit's message, read once with the form.
  const [original] = useState(() => messageFields(target.message))
  const [summary, setSummary] = useState(original.summary)
  const [description, setDescription] = useState(original.description)
  const parsed = parseCommitMessage(summary, description)
  const blocker = rewordBlocker(parsed.ok ? parsed.value : null, original)

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (parsed.ok && blocker === null && !running) {
          onSubmit(parsed.value)
        }
      }}
    >
      {header}
      <Field>
        <FieldLabel htmlFor={summaryId}>{t("reword.summary")}</FieldLabel>
        <Input
          id={summaryId}
          value={summary}
          autoComplete="off"
          spellCheck
          disabled={running}
          onChange={(event) => {
            setSummary(event.target.value)
          }}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={descriptionId}>
          {t("reword.descriptionLabel")}
        </FieldLabel>
        <Textarea
          id={descriptionId}
          value={description}
          spellCheck
          disabled={running}
          className="max-h-60 min-h-24 font-mono text-xs md:text-xs"
          onChange={(event) => {
            setDescription(event.target.value)
          }}
        />
      </Field>
      {target.pushed && (
        <Alert>
          <TriangleAlertIcon />
          <AlertDescription>{t("reword.pushed", { branch })}</AlertDescription>
        </Alert>
      )}
      {blocker !== null && (
        <p id={reasonId} className="text-xs text-muted-foreground">
          {blocker === "summary-missing"
            ? t("reword.summaryMissing")
            : t("reword.unchanged")}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("reword.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={blocker !== null || running}
          focusableWhenDisabled
          aria-describedby={blocker === null ? undefined : reasonId}
        >
          {running && <Spinner aria-hidden />}
          {running ? t("reword.submitting") : t("reword.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}
