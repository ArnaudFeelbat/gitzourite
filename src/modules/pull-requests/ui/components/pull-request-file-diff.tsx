import { ArrowLeftIcon, FileQuestionIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { DiffViewer } from "@/modules/history"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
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

import { useEscape } from "../hooks/use-escape"
import {
  usePullRequestFiles,
  type PullRequestTarget,
} from "../hooks/use-pull-requests"
import { ReadFailure } from "./read-failure"

interface PullRequestFileDiffProps {
  readonly target: PullRequestTarget
  readonly path: string
  readonly onClose: () => void
}

/**
 * The centre panel while one of a pull request's files is open: its diff,
 * in the history's viewer, with a way back to the pull request (the
 * control, or Escape).
 */
export function PullRequestFileDiff({
  target,
  path,
  onClose,
}: PullRequestFileDiffProps) {
  const { t } = useTranslation("pullRequests")
  const files = usePullRequestFiles(target)
  useEscape(onClose)
  const file = files.data?.find((changed) => changed.path === path) ?? null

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
              file === null || file.previousPath === null
                ? path
                : t("diff.renamed", { from: file.previousPath, to: path })
            }
          />
        </h2>
      </header>
      {files.isPending ? (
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
      ) : files.isError ? (
        <ReadFailure
          title={t("files.failed")}
          error={files.error}
          onRetry={() => {
            void files.refetch()
          }}
        />
      ) : file === null ? (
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
      ) : (
        <DiffViewer diff={file.diff} path={path} />
      )}
    </div>
  )
}
