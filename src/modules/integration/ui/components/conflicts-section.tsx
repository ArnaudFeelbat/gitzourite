import {
  CheckIcon,
  FileWarningIcon,
  SquareArrowOutUpRightIcon,
} from "lucide-react"
import { useId, useRef } from "react"
import { useTranslation } from "react-i18next"

import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { Conflict } from "../../domain/operation"
import { useIntegrationActions } from "../hooks/use-integration-actions"
import { useOperationStatus } from "../hooks/use-integration"
import { GitDetails } from "./git-details"
import { AbortButton, ContinueButton } from "./resolution-buttons"
import { conflictCountText, operationTitle } from "./resolution-text"

/**
 * The integration's section of the work in progress: the operation stopped
 * in progress, its unmerged files, each opened in the editor and marked
 * resolved here, then Continue or Abort. Nothing while all is merged.
 */
export function ConflictsSection() {
  const repository = useActiveRepository()
  return repository === null ? null : (
    <OperationSection key={repository.path} repository={repository.path} />
  )
}

function OperationSection({
  repository,
}: {
  readonly repository: RepositoryPath
}) {
  const { t, i18n } = useTranslation(["integration", "common"])
  const headingId = useId()
  const status = useOperationStatus(repository)
  const listRef = useRef<HTMLUListElement>(null)
  const nextStepRef = useRef<HTMLDivElement>(null)

  // A file marked resolved leaves the list with the button that had the
  // keyboard: it goes to the file now in its place, else to Continue. The
  // list may not show the new status yet, so the file left is skipped.
  const keepFocusAfter = (index: number, path: string) => {
    const marks = [
      ...(listRef.current?.querySelectorAll<HTMLElement>(
        "[data-conflict-action=mark-resolved]"
      ) ?? []),
    ].filter((mark) => mark.dataset["conflictPath"] !== path)
    const next =
      marks[Math.min(index, marks.length - 1)] ??
      nextStepRef.current?.querySelector<HTMLElement>("button")
    next?.focus()
  }

  if (status.isPending) {
    return (
      <div
        role="status"
        aria-label={t("conflicts.reading")}
        className="flex flex-col gap-2 border-b p-3"
      >
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-full" />
      </div>
    )
  }
  if (status.isError) {
    return (
      <div className="flex flex-col items-start gap-2 border-b p-3 text-xs">
        <p className="font-medium">{t("conflicts.failed")}</p>
        <p className="text-muted-foreground">
          {t(gatewayErrorTextKey(status.error.kind), { ns: "common" })}
        </p>
        <Button
          variant="outline"
          size="xs"
          onClick={() => {
            void status.refetch()
          }}
        >
          {t("conflicts.retry")}
        </Button>
        {status.error.details !== null && (
          <GitDetails details={status.error.details} />
        )}
      </div>
    )
  }
  const { data } = status
  if (data.kind === "idle" && data.conflicts.length === 0) {
    return null
  }
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 border-b py-2"
    >
      <div className="flex min-h-8 items-center gap-2 px-3">
        <h3
          id={headingId}
          className="text-xs font-medium tracking-wide text-muted-foreground uppercase"
        >
          {t("conflicts.heading")}
        </h3>
        <Badge variant="secondary">
          {new Intl.NumberFormat(i18n.language).format(data.conflicts.length)}
        </Badge>
      </div>
      <p className="px-3 text-xs">
        <span className="font-medium">{operationTitle(data, t)}</span>
        {" · "}
        <span className="text-muted-foreground">
          {data.kind === "idle"
            ? t("conflicts.idle")
            : conflictCountText(data, t)}
        </span>
      </p>
      {data.conflicts.length > 0 && (
        <ul ref={listRef} className="flex flex-col px-1">
          {data.conflicts.map((conflict, index) => (
            <li key={conflict.path}>
              <ConflictRow
                conflict={conflict}
                onResolved={() => {
                  keepFocusAfter(index, conflict.path)
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {data.kind === "in-progress" && (
        <div ref={nextStepRef} className="flex flex-wrap gap-2 px-3">
          <ContinueButton status={data} size="xs" />
          <AbortButton status={data} size="xs" />
        </div>
      )}
    </section>
  )
}

/** An unmerged file: how it conflicts, opened in the editor, marked resolved. */
function ConflictRow({
  conflict,
  onResolved,
}: {
  readonly conflict: Conflict
  /** Once it is marked resolved and every view caught up. */
  readonly onResolved: () => void
}) {
  const { t } = useTranslation("integration")
  const actions = useIntegrationActions()
  const { resolving } = actions
  const marking =
    resolving?.kind === "mark-resolved" && resolving.path === conflict.path
  return (
    <div className="flex min-w-0 items-center gap-1 px-2 py-1">
      <FileWarningIcon
        aria-hidden
        className="size-4 shrink-0 text-destructive"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <TruncatedText text={conflict.path} className="font-mono text-xs" />
        <span className="text-xs text-muted-foreground">
          {t(`conflicts.kind.${conflict.kind}`)}
        </span>
      </span>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("conflicts.open", { path: conflict.path })}
              onClick={() => {
                actions.openInEditor(conflict.path)
              }}
            />
          }
        >
          <SquareArrowOutUpRightIcon />
        </TooltipTrigger>
        <TooltipContent>{t("conflicts.openHint")}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("conflicts.markResolved", { path: conflict.path })}
              data-conflict-action="mark-resolved"
              data-conflict-path={conflict.path}
              disabled={resolving !== null}
              focusableWhenDisabled
              onClick={() => {
                actions.markResolved(conflict.path, onResolved)
              }}
            />
          }
        >
          {marking ? <Spinner aria-hidden /> : <CheckIcon />}
        </TooltipTrigger>
        <TooltipContent>{t("conflicts.markResolvedHint")}</TooltipContent>
      </Tooltip>
    </div>
  )
}
