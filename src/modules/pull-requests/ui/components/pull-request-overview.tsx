import { ArrowLeftIcon, ExternalLinkIcon, GitForkIcon } from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { shortSha } from "@/modules/history"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Separator } from "@/shared/ui/components/ui/separator"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { useFormatDate } from "@/shared/ui/hooks/use-format-date"

import type { PullRequestDetail } from "../../domain/pull-request"
import { useEscape } from "../hooks/use-escape"
import {
  usePullRequest,
  usePullRequestCommits,
  type PullRequestTarget,
} from "../hooks/use-pull-requests"
import { AuthorAvatar } from "./author-avatar"
import { ExternalLink } from "./external-link"
import { MarkdownText } from "./markdown-text"
import { PartFailure, ReadFailure } from "./read-failure"

interface PullRequestOverviewProps {
  readonly target: PullRequestTarget
  readonly onClose: () => void
}

/**
 * The centre panel while a pull request is open: what it is and says, and
 * its commits, with a way back to the graph (the control, or Escape). Its
 * checks, reviews and files are in the detail panel, as a commit's are.
 */
export function PullRequestOverview({
  target,
  onClose,
}: PullRequestOverviewProps) {
  const { t } = useTranslation("pullRequests")
  const detail = usePullRequest(target)
  useEscape(onClose)

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeftIcon />
          {t("screen.back")}
          <Kbd>{t("screen.backHint")}</Kbd>
        </Button>
      </header>
      {detail.isPending ? (
        <OverviewSkeleton />
      ) : detail.isError ? (
        <ReadFailure
          title={t("screen.failed")}
          error={detail.error}
          notFound={t("screen.notFound")}
          onRetry={() => {
            void detail.refetch()
          }}
        />
      ) : (
        <OverviewContent target={target} detail={detail.data} />
      )}
    </div>
  )
}

function OverviewSkeleton() {
  const { t } = useTranslation("pullRequests")
  return (
    <div
      role="status"
      aria-label={t("screen.reading")}
      className="flex flex-col gap-3 p-6"
    >
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="mt-6 h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  )
}

function OverviewContent({
  target,
  detail,
}: {
  readonly target: PullRequestTarget
  readonly detail: PullRequestDetail
}) {
  const { t } = useTranslation("pullRequests")
  const formatDate = useFormatDate()
  const descriptionId = useId()

  return (
    <article
      aria-label={t("screen.label", { number: detail.number })}
      className="min-h-0 flex-1 overflow-auto"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold break-words">
            {detail.title}{" "}
            <span className="font-normal text-muted-foreground">
              #{detail.number}
            </span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={detail.state === "open" ? "default" : "secondary"}>
              {t(`screen.state.${detail.state}`)}
            </Badge>
            {detail.draft && (
              <Badge variant="outline">{t("screen.draft")}</Badge>
            )}
            <AuthorAvatar author={detail.author} />
            <span>
              {t("screen.opened", {
                author: detail.author?.login ?? t("author.deleted"),
              })}{" "}
              <BranchName name={detail.source.branch} /> {t("screen.into")}{" "}
              <BranchName name={detail.target} />
            </span>
            {detail.source.fromFork && (
              <span className="flex items-center gap-1 text-muted-foreground">
                <GitForkIcon className="size-3.5" />
                {t("screen.fromFork")}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <time dateTime={detail.updatedAt.toISOString()}>
              {t("screen.updated", { date: formatDate(detail.updatedAt) })}
            </time>
            <ExternalLink
              href={detail.htmlUrl}
              className="flex items-center gap-1"
            >
              {t("screen.onGitHub")}
              <ExternalLinkIcon className="size-3" />
            </ExternalLink>
          </div>
        </header>
        <Separator />
        <section
          aria-labelledby={descriptionId}
          className="flex flex-col gap-2"
        >
          <h2 id={descriptionId} className="text-sm font-medium">
            {t("screen.description")}
          </h2>
          {detail.body === null || detail.body.trim() === "" ? (
            <p className="text-sm text-muted-foreground">
              {t("screen.noDescription")}
            </p>
          ) : (
            <MarkdownText markdown={detail.body} />
          )}
        </section>
        <Separator />
        <CommitList target={target} />
      </div>
    </article>
  )
}

function BranchName({ name }: { readonly name: string }) {
  return (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs break-all">
      {name}
    </code>
  )
}

const COMMIT_SKELETON_ROWS = 3

/** The pull request's commits, oldest first, as GitHub lists them. */
function CommitList({ target }: { readonly target: PullRequestTarget }) {
  const { t } = useTranslation("pullRequests")
  const formatDate = useFormatDate()
  const commits = usePullRequestCommits(target)
  const headingId = useId()

  if (commits.isPending) {
    return (
      <div
        role="status"
        aria-label={t("commits.reading")}
        className="flex flex-col gap-2"
      >
        {Array.from({ length: COMMIT_SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-8 w-full" />
        ))}
      </div>
    )
  }
  if (commits.isError) {
    return (
      <PartFailure
        text={t("commits.failed")}
        error={commits.error}
        onRetry={() => {
          void commits.refetch()
        }}
      />
    )
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium">
        {t("commits.heading", { count: commits.data.length })}
      </h2>
      <ol className="flex flex-col divide-y rounded-md border">
        {commits.data.map((commit) => (
          <li
            key={commit.sha}
            className="flex items-start justify-between gap-3 px-3 py-2"
          >
            <span className="flex min-w-0 flex-col">
              <span className="text-sm break-words">{commit.summary}</span>
              <time
                dateTime={commit.date.toISOString()}
                className="text-xs text-muted-foreground"
              >
                {t("commits.authored", {
                  author: commit.authorName,
                  date: formatDate(commit.date),
                })}
              </time>
            </span>
            <code className="shrink-0 font-mono text-xs text-muted-foreground">
              {shortSha(commit.sha)}
            </code>
          </li>
        ))}
      </ol>
    </section>
  )
}
