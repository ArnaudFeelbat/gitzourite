import { ArrowLeftIcon, FileQuestionIcon } from "lucide-react"
import { useEffect, useEffectEvent } from "react"
import { useTranslation } from "react-i18next"
import { Navigate } from "react-router"

import {
  DiffViewer,
  useSelectedCommit,
  type DiffRequest,
} from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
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
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import { useOpenStashFile } from "../hooks/use-open-stash-file"
import { useStashDiff, useStashList } from "../hooks/use-stashes"
import { GitDetails } from "./git-details"

/** Rows of the diff's skeleton. */
const SKELETON_ROWS = 14

interface StashDiffViewProps {
  readonly repository: RepositoryPath
}

/**
 * A file of the selected stash, its diff against the stash's base (an
 * untracked file against nothing), with a way back to the graph: the
 * control, or Escape. A stash dropped since says so.
 */
export function StashDiffView({ repository }: StashDiffViewProps) {
  const { open, closeFile } = useOpenStashFile()
  const selected = useSelectedCommit(repository)
  const stashes = useStashList(repository)

  // Escape from anywhere in the window, but not from a dialog, whose own
  // Escape closes it.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    const inDialog =
      event.target instanceof Element &&
      event.target.closest("[role=dialog], [role=alertdialog]") !== null
    if (event.key === "Escape" && !event.defaultPrevented && !inDialog) {
      event.preventDefault()
      closeFile()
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

  if (open === null || selected === null) {
    return <Navigate to="/" replace />
  }
  const stash = stashes.data?.find(({ sha }) => sha === selected)
  return (
    <div className="flex h-full flex-col">
      <DiffHeader path={open.path} onClose={closeFile} />
      {stashes.isPending ? (
        <DiffSkeleton />
      ) : stash === undefined ? (
        <Gone onClose={closeFile} />
      ) : (
        <LoadedDiff
          repository={repository}
          request={{ sha: stash.sha, path: open.path, oldPath: open.oldPath }}
        />
      )}
    </div>
  )
}

function DiffHeader({
  path,
  onClose,
}: {
  readonly path: string
  readonly onClose: () => void
}) {
  const { t } = useTranslation("stashes")
  return (
    <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
      <Button variant="ghost" size="sm" onClick={onClose}>
        <ArrowLeftIcon />
        {t("diff.back")}
        <Kbd>{t("diff.backHint")}</Kbd>
      </Button>
      <h2 className="flex min-w-0 flex-1 font-mono text-xs">
        <TruncatedText text={path} />
      </h2>
    </header>
  )
}

function LoadedDiff({
  repository,
  request,
}: {
  readonly repository: RepositoryPath
  readonly request: DiffRequest
}) {
  const { t } = useTranslation(["stashes", "common"])
  const diff = useStashDiff(repository, request)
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

/** The stash is gone, dropped or popped since. */
function Gone({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation("stashes")
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileQuestionIcon />
        </EmptyMedia>
        <EmptyTitle>
          <h2>{t("diff.goneTitle")}</h2>
        </EmptyTitle>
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
  const { t } = useTranslation("stashes")
  return (
    <div
      role="status"
      aria-label={t("diff.reading")}
      className="flex flex-col gap-1.5 p-3"
    >
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        <Skeleton
          key={row}
          className="h-3.5"
          style={{ width: `${40 + ((row * 37) % 55)}%` }}
        />
      ))}
    </div>
  )
}
