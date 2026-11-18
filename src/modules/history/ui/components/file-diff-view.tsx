import { ArrowLeftIcon } from "lucide-react"
import { useEffect, useEffectEvent } from "react"
import { useTranslation } from "react-i18next"

import type { Repository } from "@/modules/repositories"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { CommitSha } from "../../domain/commit"
import type { OpenFile } from "../hooks/history-search"
import { useFileDiff } from "../hooks/use-history"
import { DiffViewer } from "./diff-viewer"
import { GitDetails } from "./git-details"
import { TruncatedText } from "@/shared/ui/components/truncated-text"

interface FileDiffViewProps {
  readonly repository: Repository
  readonly sha: CommitSha
  readonly file: OpenFile
  readonly onClose: () => void
}

/**
 * The centre panel while a changed file is open: its diff, with a way back
 * to the graph (the control, or Escape), the selection kept.
 */
export function FileDiffView({
  repository,
  sha,
  file,
  onClose,
}: FileDiffViewProps) {
  const { t } = useTranslation("history")
  const diff = useFileDiff(repository.path, { sha, ...file })

  // Escape from anywhere in the window, but not from a dialog, whose own
  // Escape closes it.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    const inDialog =
      event.target instanceof Element &&
      event.target.closest("[role=dialog], [role=alertdialog]") !== null
    if (event.key === "Escape" && !event.defaultPrevented && !inDialog) {
      event.preventDefault()
      onClose()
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

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeftIcon />
          {t("diff.back")}
          <Kbd>{t("diff.backHint")}</Kbd>
        </Button>
        <h2 className="flex min-w-0 flex-1 font-mono text-xs">
          <TruncatedText
            text={
              file.oldPath === null
                ? file.path
                : t("diff.renamed", { from: file.oldPath, to: file.path })
            }
          />
        </h2>
      </header>
      {diff.isPending ? (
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
      ) : diff.isError ? (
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
      ) : (
        <DiffViewer diff={diff.data} path={file.path} />
      )}
    </div>
  )
}
