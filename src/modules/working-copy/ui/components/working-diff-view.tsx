import { ArrowLeftIcon, FileQuestionIcon } from "lucide-react"
import { useEffect, useEffectEvent } from "react"
import { useTranslation } from "react-i18next"
import { Navigate } from "react-router"

import { DiffViewer } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import {
  changeIn,
  diffRequestOf,
  type FileChange,
  type WorkingDiffRequest,
} from "../../domain/working-copy-status"
import { useOpenChange } from "../hooks/use-open-change"
import { useWorkingCopyStatus, useWorkingDiff } from "../hooks/use-working-copy"
import { GitDetails } from "./git-details"

interface WorkingDiffViewProps {
  readonly repository: RepositoryPath
}

/**
 * A working-copy file's diff, from the side it was opened on, with a way
 * back to the graph (the control, or Escape). The file is looked up in the
 * status, which may have moved it since.
 */
export function WorkingDiffView({ repository }: WorkingDiffViewProps) {
  const { open, closeChange } = useOpenChange()
  const status = useWorkingCopyStatus(repository)

  // Escape from anywhere in the window, but not from a dialog, whose own
  // Escape closes it.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    const inDialog =
      event.target instanceof Element &&
      event.target.closest("[role=dialog], [role=alertdialog]") !== null
    if (event.key === "Escape" && !event.defaultPrevented && !inDialog) {
      event.preventDefault()
      closeChange()
    }
  })
  // A document-wide key listener, outside React's tree.
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      onEscape(event)
    }
    document.addEventListener("keydown", listener)
    return () => {
      document.removeEventListener("keydown", listener)
    }
  }, [])

  if (open === null) {
    return <Navigate to="/" replace />
  }
  const change =
    status.data === undefined
      ? null
      : changeIn(status.data, open.area, open.path)
  return (
    <div className="flex h-full flex-col">
      <DiffHeader
        path={open.path}
        change={change}
        request={change === null ? null : diffRequestOf(change, open.area)}
        onClose={closeChange}
      />
      {status.isPending ? (
        <DiffSkeleton />
      ) : change === null ? (
        <Gone onClose={closeChange} />
      ) : (
        <LoadedDiff
          repository={repository}
          request={diffRequestOf(change, open.area)}
        />
      )}
    </div>
  )
}

interface DiffHeaderProps {
  readonly path: string
  readonly change: FileChange | null
  readonly request: WorkingDiffRequest | null
  readonly onClose: () => void
}

function DiffHeader({ path, change, request, onClose }: DiffHeaderProps) {
  const { t } = useTranslation("workingCopy")
  const oldPath = change?.oldPath ?? null
  return (
    <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
      <Button variant="ghost" size="sm" onClick={onClose}>
        <ArrowLeftIcon />
        {t("diff.back")}
        <Kbd>{t("diff.backHint")}</Kbd>
      </Button>
      <h2 className="flex min-w-0 flex-1 font-mono text-xs">
        <TruncatedText
          text={
            oldPath === null
              ? path
              : t("diff.renamed", { from: oldPath, to: path })
          }
        />
      </h2>
      {request !== null && (
        <Badge variant="secondary">{t(`diff.${request.side}`)}</Badge>
      )}
    </header>
  )
}

function LoadedDiff({
  repository,
  request,
}: {
  readonly repository: RepositoryPath
  readonly request: WorkingDiffRequest
}) {
  const { t } = useTranslation(["workingCopy", "common"])
  const diff = useWorkingDiff(repository, request)
  if (diff.isPending) {
    return <DiffSkeleton />
  }
  if (diff.isError) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>
            <h2>{t("diff.failed")}</h2>
          </EmptyTitle>
          <EmptyDescription>
            {t(gatewayErrorTextKey(diff.error.kind), { ns: "common" })}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            onClick={() => {
              void diff.refetch()
            }}
          >
            {t("diff.retry")}
          </Button>
          {diff.error.details !== null && (
            <GitDetails details={diff.error.details} />
          )}
        </EmptyContent>
      </Empty>
    )
  }
  return <DiffViewer diff={diff.data} path={request.path} />
}

/** The file has no change on that side any more. */
function Gone({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation("workingCopy")
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileQuestionIcon />
        </EmptyMedia>
        <EmptyTitle>
          <h2>{t("diff.goneTitle")}</h2>
        </EmptyTitle>
        <EmptyDescription>{t("diff.goneDescription")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onClick={onClose}>
          {t("diff.back")}
        </Button>
      </EmptyContent>
    </Empty>
  )
}

function DiffSkeleton() {
  const { t } = useTranslation("workingCopy")
  return (
    <div
      role="status"
      aria-label={t("diff.reading")}
      className="flex flex-col gap-1.5 p-3"
    >
      {Array.from({ length: 14 }, (_, row) => (
        <Skeleton
          key={row}
          className="h-3.5"
          style={{ width: `${40 + ((row * 37) % 55)}%` }}
        />
      ))}
    </div>
  )
}
