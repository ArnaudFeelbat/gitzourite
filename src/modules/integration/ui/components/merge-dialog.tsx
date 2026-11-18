import { useMutation } from "@tanstack/react-query"
import type { TFunction } from "i18next"
import { CircleAlertIcon, InfoIcon } from "lucide-react"
import { useId, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { useBranchList, type BranchName } from "@/modules/branches"
import type { RepositoryPath } from "@/modules/repositories"
import type { GatewayError } from "@/shared/application"
import { assertNever, type Result } from "@/shared/domain"
import { Alert, AlertTitle } from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"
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
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/shared/ui/components/ui/field"
import { Input } from "@/shared/ui/components/ui/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@/shared/ui/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/components/ui/select"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { Textarea } from "@/shared/ui/components/ui/textarea"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  defaultSquashMessage,
  mergeBlocker,
  mergeModeAvailability,
  mergeSourceLabel,
  type MergeBlocker,
  type MergeMode,
  type MergeModeAvailability,
  type MergeModeKind,
  type MergeModeUnavailable,
  type MergePreview,
  type MergeSource,
} from "../../domain/merge"
import type { OperationStatus } from "../../domain/operation"
import type { IntegrationOutcome, MergeFailure } from "../../domain/outcome"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { useMergePreview, useOperationStatus } from "../hooks/use-integration"
import { intoLabel } from "./current-branch"
import { GitDetails } from "./git-details"
import { blockerText } from "./operation-text"
import { toastFailure, toastGatewayError } from "./outcome-toasts"

type Translate = TFunction<"integration">

/** What the merge dialog was opened for. */
export interface MergeRequest {
  /** The branch to merge; null asks the person to pick one. */
  readonly source: MergeSource | null
  /** HEAD's branch when the dialog opened; null on a detached HEAD. */
  readonly into: BranchName | null
}

/** A merge as sent: what, into what, how. */
interface MergeOrder {
  readonly repository: RepositoryPath
  readonly source: MergeSource
  readonly into: BranchName | null
  readonly mode: MergeMode
}

const MODE_KINDS: readonly MergeModeKind[] = [
  "merge-commit",
  "squash",
  "fast-forward",
]

/**
 * Merges a branch into the one checked out: as a merge commit, a squash
 * with an editable message, or a fast-forward when HEAD has no commit of
 * its own. Modes that cannot apply are greyed with the reason. While git
 * runs, the dialog can be neither sent again nor closed; then a toast says
 * how it went.
 */
export function MergeDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<MergeRequest>>
}) {
  const { t } = useTranslation("integration")
  const { integration } = useContainer()
  const reload = useReloadRepository()
  const merge = useMutation({
    mutationFn: ({ repository, source, mode }: MergeOrder) =>
      integration.merger.merge(repository, source, mode),
    onSuccess: async (outcome, order) => {
      dialog.close()
      showMergeOutcome(outcome, order, t)
      if (!(outcome.ok && outcome.value.kind === "up-to-date")) {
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
        if (!open && !merge.isPending) {
          dialog.close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        {request !== null && (
          // Mounted with the dialog, so each opening starts afresh.
          <MergeForm
            repository={request.repository}
            request={request.subject}
            running={merge.isPending}
            onCancel={dialog.close}
            onSubmit={(source, mode) => {
              merge.mutate({
                repository: request.repository,
                source,
                into: request.subject.into,
                mode,
              })
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface MergeFormProps {
  readonly repository: RepositoryPath
  readonly request: MergeRequest
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (source: MergeSource, mode: MergeMode) => void
}

const IDLE: OperationStatus = { kind: "idle", conflicts: [] }

function MergeForm({
  repository,
  request,
  running,
  onCancel,
  onSubmit,
}: MergeFormProps) {
  const { t } = useTranslation("integration")
  const [source, setSource] = useState(request.source)
  const [chosen, setChosen] = useState<MergeModeKind | null>(null)
  // Null until edited: the message then follows the source picked.
  const [summary, setSummary] = useState<string | null>(null)
  const [description, setDescription] = useState("")
  const status = useOperationStatus(repository)
  const { into } = request
  const blocker =
    source === null
      ? null
      : mergeBlocker({ head: into, source, operation: status.data ?? IDLE })
  const preview = useMergePreview(
    repository,
    blocker === null && status.isSuccess ? source : null
  )
  const availability =
    preview.data === undefined ? null : mergeModeAvailability(preview.data)
  const mode = availability === null ? null : modeOf(chosen, availability)
  const squash =
    source === null ? null : defaultSquashMessage(source, request.into)
  const shownSummary = summary ?? squash?.summary ?? ""
  const summaryMissing = mode === "squash" && shownSummary.trim() === ""

  const target = intoLabel(into)
  const ready =
    source !== null &&
    blocker === null &&
    mode !== null &&
    !summaryMissing &&
    !running

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!ready) {
          return
        }
        onSubmit(source, modeRequest(mode, shownSummary, description))
      }}
    >
      <DialogHeader>
        <DialogTitle className="break-words">
          {source === null
            ? t("merge.titlePick", { into: target })
            : t("merge.title", {
                source: mergeSourceLabel(source),
                into: target,
              })}
        </DialogTitle>
        <DialogDescription>{t("merge.description")}</DialogDescription>
      </DialogHeader>
      {request.source === null && (
        <SourcePicker
          repository={repository}
          into={into}
          source={source}
          disabled={running}
          onPick={(picked) => {
            setSource(picked)
            setChosen(null)
            setSummary(null)
          }}
        />
      )}
      {source !== null && blocker !== null && (
        <BlockerAlert
          blocker={blocker}
          status={status.data ?? IDLE}
          source={source}
        />
      )}
      {source !== null && blocker === null && (
        <MergeModes
          preview={preview.data ?? null}
          failure={preview.error}
          loading={preview.isPending || status.isPending}
          onRetry={() => {
            void preview.refetch()
          }}
          source={source}
          into={target}
          mode={mode}
          running={running}
          onChoose={setChosen}
        >
          {mode === "squash" && (
            <SquashFields
              summary={shownSummary}
              description={description}
              missing={summaryMissing}
              disabled={running}
              onSummary={setSummary}
              onDescription={setDescription}
            />
          )}
        </MergeModes>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("merge.cancel")}
        </Button>
        <Button type="submit" disabled={!ready} focusableWhenDisabled>
          {running && <Spinner aria-hidden />}
          {running ? t("merge.submitting") : t("merge.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The mode chosen while it applies, else the first that does. */
function modeOf(
  chosen: MergeModeKind | null,
  availability: MergeModeAvailability
): MergeModeKind | null {
  if (chosen !== null && availability[chosen] === null) {
    return chosen
  }
  return MODE_KINDS.find((kind) => availability[kind] === null) ?? null
}

function modeRequest(
  kind: MergeModeKind,
  summary: string,
  description: string
): MergeMode {
  switch (kind) {
    case "merge-commit":
      return { kind: "merge-commit" }
    case "squash":
      return {
        kind: "squash",
        message: {
          summary: summary.trim(),
          description: description.trim() === "" ? null : description.trim(),
        },
      }
    case "fast-forward":
      return { kind: "fast-forward" }
    default:
      return assertNever(kind)
  }
}

/** A select value for each branch; local and remote names may collide. */
function sourceKey(source: MergeSource): string {
  return `${source.kind}:${mergeSourceLabel(source)}`
}

interface SourcePickerProps {
  readonly repository: RepositoryPath
  readonly into: BranchName | null
  readonly source: MergeSource | null
  readonly disabled: boolean
  readonly onPick: (source: MergeSource) => void
}

/** Every branch but the one checked out: local first, then remote. */
function SourcePicker({
  repository,
  into,
  source,
  disabled,
  onPick,
}: SourcePickerProps) {
  const { t } = useTranslation("integration")
  const pickerId = useId()
  const branches = useBranchList(repository)
  if (branches.isPending) {
    return <Skeleton aria-label={t("merge.readingBranches")} className="h-8" />
  }
  if (branches.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-muted-foreground">{t("merge.branchesFailed")}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void branches.refetch()
          }}
        >
          {t("merge.retry")}
        </Button>
      </div>
    )
  }
  const local: readonly MergeSource[] = branches.data.local
    .filter(({ name }) => name !== into)
    .map(({ name }) => ({ kind: "local", name }))
  const remote: readonly MergeSource[] = branches.data.remote.map(
    ({ remote: remoteName, name }) => ({
      kind: "remote",
      remote: remoteName,
      name,
    })
  )
  const sources = [...local, ...remote]
  const items = sources.map((candidate) => ({
    value: sourceKey(candidate),
    label: mergeSourceLabel(candidate),
  }))
  return (
    <Field>
      <FieldLabel htmlFor={pickerId}>{t("merge.source")}</FieldLabel>
      <Select
        items={items}
        value={source === null ? null : sourceKey(source)}
        disabled={disabled}
        onValueChange={(value) => {
          const picked = sources.find(
            (candidate) => sourceKey(candidate) === value
          )
          if (picked !== undefined) {
            onPick(picked)
          }
        }}
      >
        <SelectTrigger id={pickerId} className="w-full">
          <SelectValue placeholder={t("merge.sourcePlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          {local.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("merge.local")}</SelectLabel>
              {local.map((candidate) => (
                <SelectItem
                  key={sourceKey(candidate)}
                  value={sourceKey(candidate)}
                >
                  {mergeSourceLabel(candidate)}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {remote.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("merge.remote")}</SelectLabel>
              {remote.map((candidate) => (
                <SelectItem
                  key={sourceKey(candidate)}
                  value={sourceKey(candidate)}
                >
                  {mergeSourceLabel(candidate)}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>
    </Field>
  )
}

function BlockerAlert({
  blocker,
  status,
  source,
}: {
  readonly blocker: MergeBlocker
  readonly status: OperationStatus
  readonly source: MergeSource
}) {
  const { t } = useTranslation("integration")
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle className="whitespace-normal">
        {blockerText(blocker, status, source, t)}
      </AlertTitle>
    </Alert>
  )
}

interface MergeModesProps {
  readonly preview: MergePreview | null
  readonly failure: GatewayError | null
  readonly loading: boolean
  readonly onRetry: () => void
  readonly source: MergeSource
  readonly into: string
  readonly mode: MergeModeKind | null
  readonly running: boolean
  readonly onChoose: (kind: MergeModeKind) => void
  /** What the chosen mode needs more: the squash message. */
  readonly children: ReactNode
}

/** The three modes, those that cannot apply greyed with the reason. */
function MergeModes({
  preview,
  failure,
  loading,
  onRetry,
  source,
  into,
  mode,
  running,
  onChoose,
  children,
}: MergeModesProps) {
  const { t } = useTranslation("integration")
  const legendId = useId()
  const label = mergeSourceLabel(source)
  if (failure !== null) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-muted-foreground">{t("merge.previewFailed")}</p>
        {failure.details !== null && <GitDetails details={failure.details} />}
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t("merge.retry")}
        </Button>
      </div>
    )
  }
  if (loading || preview === null) {
    return (
      <div aria-label={t("merge.previewing")} className="flex flex-col gap-2">
        {MODE_KINDS.map((kind) => (
          <Skeleton key={kind} className="h-9 w-full" />
        ))}
      </div>
    )
  }
  const availability = mergeModeAvailability(preview)
  const upToDate = preview.commits === 0
  return (
    <div className="flex flex-col gap-4">
      {upToDate && (
        <Alert>
          <InfoIcon />
          <AlertTitle className="whitespace-normal">
            {t("merge.upToDate", { source: label, into })}
          </AlertTitle>
        </Alert>
      )}
      <FieldSet disabled={running}>
        <FieldLegend id={legendId} variant="label">
          {t("merge.mode")}
        </FieldLegend>
        <RadioGroup
          aria-labelledby={legendId}
          value={mode}
          onValueChange={(value) => {
            const kind = MODE_KINDS.find((candidate) => candidate === value)
            if (kind !== undefined) {
              onChoose(kind)
            }
          }}
        >
          {MODE_KINDS.map((kind) => (
            <ModeOption
              key={kind}
              kind={kind}
              unavailable={availability[kind]}
              source={label}
              into={into}
            />
          ))}
        </RadioGroup>
      </FieldSet>
      {children}
      {mode !== null && (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {consequenceText(mode, preview.commits, label, into, t)}
        </p>
      )}
    </div>
  )
}

interface ModeOptionProps {
  readonly kind: MergeModeKind
  readonly unavailable: MergeModeUnavailable | null
  readonly source: string
  readonly into: string
}

function ModeOption({ kind, unavailable, source, into }: ModeOptionProps) {
  const { t } = useTranslation("integration")
  const id = useId()
  const descriptionId = useId()
  return (
    <Field orientation="horizontal" data-disabled={unavailable !== null}>
      <RadioGroupItem
        id={id}
        value={kind}
        disabled={unavailable !== null}
        aria-describedby={descriptionId}
      />
      <FieldContent>
        <FieldLabel htmlFor={id}>{modeName(kind, t)}</FieldLabel>
        <FieldDescription id={descriptionId}>
          {unavailable === null
            ? modeHint(kind, t)
            : unavailableText(unavailable, source, into, t)}
        </FieldDescription>
      </FieldContent>
    </Field>
  )
}

function modeName(kind: MergeModeKind, t: Translate): string {
  switch (kind) {
    case "merge-commit":
      return t("merge.modes.mergeCommit")
    case "squash":
      return t("merge.modes.squash")
    case "fast-forward":
      return t("merge.modes.fastForward")
    default:
      return assertNever(kind)
  }
}

function modeHint(kind: MergeModeKind, t: Translate): string {
  switch (kind) {
    case "merge-commit":
      return t("merge.modes.mergeCommitHint")
    case "squash":
      return t("merge.modes.squashHint")
    case "fast-forward":
      return t("merge.modes.fastForwardHint")
    default:
      return assertNever(kind)
  }
}

function unavailableText(
  reason: MergeModeUnavailable,
  source: string,
  into: string,
  t: Translate
): string {
  switch (reason) {
    case "up-to-date":
      return t("merge.unavailable.upToDate", { source, into })
    case "diverged":
      return t("merge.unavailable.diverged", { source, into })
    default:
      return assertNever(reason)
  }
}

/** The sentence of what the merge will do. */
function consequenceText(
  kind: MergeModeKind,
  commits: number,
  source: string,
  into: string,
  t: Translate
): string {
  switch (kind) {
    case "merge-commit":
      return t("merge.consequence.mergeCommit", {
        source,
        into,
        count: commits,
      })
    case "squash":
      return t("merge.consequence.squash", { source, into, count: commits })
    case "fast-forward":
      return t("merge.consequence.fastForward", {
        source,
        into,
        count: commits,
      })
    default:
      return assertNever(kind)
  }
}

interface SquashFieldsProps {
  readonly summary: string
  readonly description: string
  readonly missing: boolean
  readonly disabled: boolean
  readonly onSummary: (summary: string) => void
  readonly onDescription: (description: string) => void
}

/** The squash commit's message, pre-filled, editable. */
function SquashFields({
  summary,
  description,
  missing,
  disabled,
  onSummary,
  onDescription,
}: SquashFieldsProps) {
  const { t } = useTranslation("integration")
  const summaryId = useId()
  const descriptionId = useId()
  return (
    <FieldSet disabled={disabled}>
      <Field data-invalid={missing}>
        <FieldLabel htmlFor={summaryId}>{t("merge.squashSummary")}</FieldLabel>
        <Input
          id={summaryId}
          autoComplete="off"
          spellCheck
          aria-invalid={missing}
          value={summary}
          onChange={(event) => {
            onSummary(event.target.value)
          }}
        />
        {missing && <FieldError>{t("merge.squashSummaryMissing")}</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor={descriptionId}>
          {t("merge.squashDescription")}
        </FieldLabel>
        <Textarea
          id={descriptionId}
          spellCheck
          className="max-h-40 min-h-16 font-mono text-xs md:text-xs"
          value={description}
          onChange={(event) => {
            onDescription(event.target.value)
          }}
        />
      </Field>
    </FieldSet>
  )
}

/** Says in a toast how the merge went. */
function showMergeOutcome(
  outcome: Result<IntegrationOutcome, MergeFailure>,
  { source: merged, into: target, mode }: MergeOrder,
  t: Translate
): void {
  const source = mergeSourceLabel(merged)
  const into = intoLabel(target)
  if (!outcome.ok) {
    toastFailure(
      mergeFailureText(outcome.error, source, into, t),
      outcome.error.details
    )
    return
  }
  const { value } = outcome
  switch (value.kind) {
    case "done":
      toast.success(doneText(mode.kind, source, into, t))
      return
    case "up-to-date":
      toast.info(t("merge.outcome.upToDate", { source, into }))
      return
    case "conflicted":
      toast.warning(
        t("merge.outcome.conflicted", {
          source,
          count: value.conflicts.length,
        })
      )
      return
    default:
      return assertNever(value)
  }
}

function doneText(
  kind: MergeModeKind,
  source: string,
  into: string,
  t: Translate
): string {
  switch (kind) {
    case "merge-commit":
      return t("merge.outcome.merged", { source, into })
    case "squash":
      return t("merge.outcome.squashed", { source, into })
    case "fast-forward":
      return t("merge.outcome.fastForwarded", { source, into })
    default:
      return assertNever(kind)
  }
}

function mergeFailureText(
  failure: MergeFailure,
  source: string,
  into: string,
  t: Translate
): string {
  switch (failure.kind) {
    case "would-overwrite":
      return t("merge.failure.wouldOverwrite")
    case "not-fast-forward":
      return t("merge.failure.notFastForward", { source, into })
    case "nothing-to-commit":
      return t("merge.failure.nothingToCommit", { source, into })
    case "hook-failed":
      return t("failure.hookFailed")
    case "operation-in-progress":
      return t("failure.operationInProgress")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    default:
      return assertNever(failure)
  }
}
