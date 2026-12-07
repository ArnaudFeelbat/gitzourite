import { useTranslation } from "react-i18next"

import {
  FileStatusIcon,
  shortSha,
  useSelectCommit,
  type ChangedFile,
} from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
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
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useFormatDate } from "@/shared/ui/hooks/use-format-date"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import { stashPlace, type Stash } from "../../domain/stash"
import { useOpenStashFile } from "../hooks/use-open-stash-file"
import { useStashActions, type StashRequest } from "../hooks/use-stash-actions"
import { useStashFiles } from "../hooks/use-stashes"
import { stashMenuEntries } from "./stash-menu-entries"

interface StashDetailPanelProps {
  readonly repository: RepositoryPath
  readonly stash: Stash
}

/**
 * The detail panel while a stash is selected: its message, its place, the
 * commit it was stashed on, when, what can be done with it, and the files
 * it holds, untracked ones included, each opening its diff.
 */
export function StashDetailPanel({ repository, stash }: StashDetailPanelProps) {
  const { t } = useTranslation("stashes")
  const formatDate = useFormatDate()
  const selectCommit = useSelectCommit()
  const place = stashPlace(stash)
  return (
    <section
      aria-label={t("detail.label")}
      className="flex h-full flex-col overflow-auto"
    >
      <div className="flex flex-col gap-3 p-4">
        <h2 className="text-base font-semibold break-words">{stash.message}</h2>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{t("detail.place")}</dt>
          <dd className="font-mono text-xs leading-5">{place}</dd>
          <dt className="text-muted-foreground">{t("detail.base")}</dt>
          <dd>
            <Button
              variant="outline"
              size="xs"
              className="font-mono"
              aria-label={t("detail.selectBase", {
                sha: shortSha(stash.base),
              })}
              onClick={() => {
                selectCommit(repository, stash.base, { focusGraph: true })
              }}
            >
              {shortSha(stash.base)}
            </Button>
          </dd>
          <dt className="text-muted-foreground">{t("detail.date")}</dt>
          <dd>
            <time dateTime={stash.date.toISOString()}>
              {formatDate(stash.date)}
            </time>
          </dd>
        </dl>
        <StashButtons request={{ repository, stash }} />
      </div>
      <Separator />
      <StashFiles repository={repository} stash={stash} />
    </section>
  )
}

/** Apply, Pop and Drop, as the stash's menus offer them. */
function StashButtons({ request }: { readonly request: StashRequest }) {
  const { t } = useTranslation("stashes")
  const actions = useStashActions()
  return (
    <div
      role="group"
      aria-label={t("detail.actions")}
      className="flex flex-wrap gap-2"
    >
      {stashMenuEntries(request, actions, t).map((entry) => {
        const { icon: Icon } = entry
        return (
          <Button
            key={entry.id}
            variant={entry.operation === "drop" ? "destructive" : "outline"}
            size="sm"
            disabled={entry.disabledReason !== null}
            focusableWhenDisabled
            onClick={entry.run}
          >
            {actions.running === entry.operation ? (
              <Spinner aria-hidden />
            ) : (
              <Icon />
            )}
            {entry.label}
          </Button>
        )
      })}
    </div>
  )
}

function StashFiles({ repository, stash }: StashDetailPanelProps) {
  const { t } = useTranslation(["stashes", "common"])
  const files = useStashFiles(repository, stash.sha)
  const { open, openFile } = useOpenStashFile()

  if (files.isPending) {
    return (
      <div
        role="status"
        aria-label={t("detail.reading")}
        className="flex flex-col gap-2 p-4"
      >
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    )
  }
  if (files.isError) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            <h3>{t("detail.failed")}</h3>
          </EmptyTitle>
          <EmptyDescription>
            {t(gatewayErrorTextKey(files.error.kind), { ns: "common" })}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() => {
              void files.refetch()
            }}
          >
            {t("detail.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <div className="flex flex-col gap-2 p-4">
      <h3 className="text-sm font-medium">
        {t("detail.files", { count: files.data.length })}
      </h3>
      {files.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("detail.noFiles")}</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {files.data.map((file) => (
            <li key={`${file.oldPath ?? ""}→${file.path}`}>
              <StashFileRow
                file={file}
                isOpen={open?.path === file.path}
                onOpen={() => {
                  openFile({ path: file.path, oldPath: file.oldPath })
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface StashFileRowProps {
  readonly file: ChangedFile
  /** Its diff shows in the centre panel. */
  readonly isOpen: boolean
  readonly onOpen: () => void
}

/** One file of the stash: its status and its path; choosing it opens its diff. */
function StashFileRow({ file, isOpen, onOpen }: StashFileRowProps) {
  const { t, i18n } = useTranslation("stashes")
  const format = new Intl.NumberFormat(i18n.language)
  return (
    <Button
      variant="ghost"
      aria-current={isOpen ? "true" : undefined}
      aria-label={t("detail.openDiff", { path: file.path })}
      onClick={onOpen}
      className="h-auto w-full min-w-0 justify-start gap-2 px-2 py-1 font-normal aria-[current=true]:bg-muted"
    >
      <FileStatusIcon status={file.status} />
      <TruncatedText
        text={file.path}
        className="min-w-0 flex-1 text-left font-mono text-xs"
      />
      {file.additions === null || file.deletions === null ? (
        <span className="text-xs text-muted-foreground">
          {t("detail.binary")}
        </span>
      ) : (
        <span aria-hidden className="shrink-0 font-mono text-xs tabular-nums">
          <span className="text-diff-addition-strong">
            +{format.format(file.additions)}
          </span>{" "}
          <span className="text-diff-deletion-strong">
            −{format.format(file.deletions)}
          </span>
        </span>
      )}
    </Button>
  )
}
