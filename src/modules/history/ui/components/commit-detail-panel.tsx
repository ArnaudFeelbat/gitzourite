import { useTranslation } from "react-i18next"

import { useActiveRepository, type Repository } from "@/modules/repositories"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { Separator } from "@/shared/ui/components/ui/separator"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { usePinnedRows } from "@/shared/ui/hooks/use-graph-pinned-rows"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import {
  committedByAnother,
  shortSha,
  splitMessage,
  type CommitSha,
  type Signature,
} from "../../domain/commit"
import {
  lineTotals,
  type ChangedFile,
  type CommitDetail,
} from "../../domain/commit-detail"
import { useFormatDate } from "@/shared/ui/hooks/use-format-date"
import { useCommitDetail } from "../hooks/use-history"
import type { OpenFile } from "../hooks/history-search"
import { useHistorySearch } from "../hooks/use-history-search"
import { FileStatusIcon } from "./file-status-icon"
import { TruncatedText } from "@/shared/ui/components/truncated-text"

/**
 * The detail panel of the history screen: the selected commit, read from
 * the address, so it follows the graph's selection.
 */
export function CommitDetailPanel() {
  const repository = useActiveRepository()
  return repository === null ? (
    <NothingSelected />
  ) : (
    <SelectedCommit repository={repository} />
  )
}

function NothingSelected() {
  const { t } = useTranslation("history")
  return (
    <p className="p-4 text-muted-foreground">{t("detail.nothingSelected")}</p>
  )
}

function SelectedCommit({ repository }: { readonly repository: Repository }) {
  const search = useHistorySearch(repository.path)
  const pinnedRows = usePinnedRows()
  if (search.pinned !== null) {
    // A pinned row's panel is its module's, listed in the graph or not.
    const row = pinnedRows.find(
      ({ id, repository: path }) =>
        id === search.pinned && path === repository.path
    )
    return row?.detailPanel ?? <NothingSelected />
  }
  if (search.selected === null) {
    return <NothingSelected />
  }
  return (
    <CommitDetailView
      key={search.selected}
      repository={repository}
      sha={search.selected}
      onSelect={search.select}
      openFile={search.file}
      onOpenFile={search.openFile}
    />
  )
}

/** What the panel does with the changed files: open one's diff. */
interface FileOpening {
  readonly openFile: OpenFile | null
  readonly onOpenFile: (file: OpenFile) => void
}

interface CommitDetailViewProps extends FileOpening {
  readonly repository: Repository
  readonly sha: CommitSha
  readonly onSelect: (sha: CommitSha) => void
}

function CommitDetailView({
  repository,
  sha,
  onSelect,
  openFile,
  onOpenFile,
}: CommitDetailViewProps) {
  const { t } = useTranslation("history")
  const detail = useCommitDetail(repository.path, sha)

  if (detail.isPending) {
    return (
      <div
        role="status"
        aria-label={t("detail.reading")}
        className="flex flex-col gap-3 p-4"
      >
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-4 h-4 w-2/3" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    )
  }
  if (detail.isError) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            <h2>{t("detail.failed")}</h2>
          </EmptyTitle>
          <EmptyDescription>
            {detail.error.kind === "not-found"
              ? t("detail.notFound")
              : t(gatewayErrorTextKey(detail.error.kind), { ns: "common" })}
          </EmptyDescription>
        </EmptyHeader>
        {detail.error.kind !== "not-found" && (
          <EmptyContent>
            <Button
              variant="outline"
              onClick={() => {
                void detail.refetch()
              }}
            >
              {t("detail.retry")}
            </Button>
          </EmptyContent>
        )}
      </Empty>
    )
  }
  return (
    <CommitDetailContent
      detail={detail.data}
      onSelect={onSelect}
      openFile={openFile}
      onOpenFile={onOpenFile}
    />
  )
}

interface CommitDetailContentProps extends FileOpening {
  readonly detail: CommitDetail
  readonly onSelect: (sha: CommitSha) => void
}

function CommitDetailContent({
  detail,
  onSelect,
  openFile,
  onOpenFile,
}: CommitDetailContentProps) {
  const { t } = useTranslation("history")
  const formatDate = useFormatDate()
  const { summary, body } = splitMessage(detail.message)
  const totals = lineTotals(detail.files)

  return (
    <section
      aria-label={t("detail.label")}
      className="flex h-full flex-col overflow-auto"
    >
      <div className="flex flex-col gap-3 p-4">
        <h2 className="text-base font-semibold break-words">{summary}</h2>
        {body !== "" && (
          <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">
            {body}
          </p>
        )}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{t("detail.sha")}</dt>
          <dd className="font-mono text-xs leading-5 break-all">
            {detail.sha}
          </dd>
          <dt className="text-muted-foreground">{t("detail.author")}</dt>
          <dd>
            <Person
              signature={detail.author}
              when={t("detail.authored", {
                date: formatDate(detail.author.date),
              })}
            />
          </dd>
          {committedByAnother(detail) && (
            <>
              <dt className="text-muted-foreground">{t("detail.committer")}</dt>
              <dd>
                <Person
                  signature={detail.committer}
                  when={t("detail.committed", {
                    date: formatDate(detail.committer.date),
                  })}
                />
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">
            {detail.parents.length > 1
              ? t("detail.parents")
              : t("detail.parent")}
          </dt>
          <dd className="flex flex-wrap gap-1">
            {detail.parents.length === 0
              ? t("detail.noParent")
              : detail.parents.map((parent) => (
                  <Button
                    key={parent}
                    variant="outline"
                    size="xs"
                    className="font-mono"
                    aria-label={t("detail.selectParent", {
                      sha: shortSha(parent),
                    })}
                    onClick={() => {
                      onSelect(parent)
                    }}
                  >
                    {shortSha(parent)}
                  </Button>
                ))}
          </dd>
        </dl>
      </div>
      <Separator />
      <ChangedFiles
        files={detail.files}
        totals={totals}
        openFile={openFile}
        onOpenFile={onOpenFile}
      />
    </section>
  )
}

function Person({
  signature,
  when,
}: {
  readonly signature: Signature
  readonly when: string
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="break-words">
        {signature.name}{" "}
        <span className="text-muted-foreground">&lt;{signature.email}&gt;</span>
      </span>
      <time
        dateTime={signature.date.toISOString()}
        className="text-xs text-muted-foreground"
      >
        {when}
      </time>
    </span>
  )
}

interface ChangedFilesProps extends FileOpening {
  readonly files: readonly ChangedFile[]
  readonly totals: ReturnType<typeof lineTotals>
}

function ChangedFiles({
  files,
  totals,
  openFile,
  onOpenFile,
}: ChangedFilesProps) {
  const { t } = useTranslation("history")
  return (
    <div className="flex flex-col gap-2 p-4">
      <h3 className="flex items-center justify-between gap-2 text-sm font-medium">
        {t("detail.files", { count: files.length })}
        {files.length > 0 && <LineCounts {...totals} />}
      </h3>
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("detail.noFiles")}</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {files.map((file) => (
            <li key={`${file.oldPath ?? ""}→${file.path}`}>
              <ChangedFileRow
                file={file}
                isOpen={openFile?.path === file.path}
                onOpen={() => {
                  onOpenFile({ path: file.path, oldPath: file.oldPath })
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface ChangedFileRowProps {
  readonly file: ChangedFile
  /** Its diff shows in the centre panel. */
  readonly isOpen: boolean
  readonly onOpen: () => void
}

/**
 * One changed file: its status, its path, and its line counts; choosing it
 * opens its diff.
 */
function ChangedFileRow({ file, isOpen, onOpen }: ChangedFileRowProps) {
  const { t } = useTranslation("history")
  return (
    <Button
      variant="ghost"
      aria-current={isOpen ? "true" : undefined}
      aria-label={t("detail.openDiff", { path: file.path })}
      onClick={onOpen}
      className="h-auto w-full min-w-0 justify-start gap-2 px-2 py-1 font-normal aria-[current=true]:bg-muted"
    >
      <FileStatusIcon status={file.status} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <TruncatedText text={file.path} className="font-mono text-xs" />
        {file.oldPath !== null && (
          <TruncatedText
            text={t("detail.renamedFrom", { path: file.oldPath })}
            className="font-mono text-xs text-muted-foreground"
          />
        )}
      </span>
      {file.additions === null || file.deletions === null ? (
        <span className="text-xs text-muted-foreground">
          {t("detail.binary")}
        </span>
      ) : (
        <LineCounts additions={file.additions} deletions={file.deletions} />
      )}
    </Button>
  )
}

function LineCounts({
  additions,
  deletions,
}: {
  readonly additions: number
  readonly deletions: number
}) {
  const { t, i18n } = useTranslation("history")
  const format = new Intl.NumberFormat(i18n.language)
  return (
    <span className="shrink-0 font-mono text-xs tabular-nums">
      <span aria-hidden>
        <span className="text-diff-addition-strong">
          +{format.format(additions)}
        </span>{" "}
        <span className="text-diff-deletion-strong">
          −{format.format(deletions)}
        </span>
      </span>
      <span className="sr-only">
        {t("detail.linesLabel", {
          additions: format.format(additions),
          deletions: format.format(deletions),
        })}
      </span>
    </span>
  )
}
