import { GitPullRequestIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Navigate } from "react-router"

import { WorkspacePage, type Repository } from "@/modules/repositories"
import { assertNever } from "@/shared/domain"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { Button } from "@/shared/ui/components/ui/button"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import { GatewayDetails } from "../components/gateway-details"
import { PullRequestFileDiff } from "../components/pull-request-file-diff"
import { PullRequestOverview } from "../components/pull-request-overview"
import { useOpenPullRequest } from "../hooks/use-open-pull-request"
import { usePullRequestShown } from "../hooks/use-pull-request-target"

/**
 * The centre panel while a pull request is open, in place of the graph:
 * the workspace's own states, then the pull request, or one of its files'
 * diff.
 */
export function PullRequestPage() {
  return (
    <WorkspacePage>
      {(repository) => (
        <PullRequestScreen key={repository.path} repository={repository} />
      )}
    </WorkspacePage>
  )
}

function PullRequestScreen({
  repository,
}: {
  readonly repository: Repository
}) {
  const { t } = useTranslation(["pullRequests", "common"])
  const shown = usePullRequestShown(repository)
  const { closeFile, closePullRequest } = useOpenPullRequest()

  switch (shown.kind) {
    case "none":
      // No pull request in the address, or another tab's: the graph.
      return <Navigate to="/" replace />
    case "reading":
      return (
        <div
          role="status"
          aria-label={t("screen.reading")}
          className="flex flex-col gap-3 p-6"
        >
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      )
    case "origin-failed":
      return (
        <Empty className="h-full">
          <EmptyHeader>
            <EmptyTitle>
              <h2>{t("screen.failed")}</h2>
            </EmptyTitle>
            <EmptyDescription>
              {t(gatewayErrorTextKey(shown.error.kind), { ns: "common" })}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={shown.retry}>
              {t("screen.retry")}
            </Button>
            {shown.error.details !== null && (
              <GatewayDetails details={shown.error.details} />
            )}
          </EmptyContent>
        </Empty>
      )
    case "not-on-github":
      return (
        <Empty className="h-full">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GitPullRequestIcon />
            </EmptyMedia>
            <EmptyTitle>
              <h2>{t("screen.notOnGitHub")}</h2>
            </EmptyTitle>
            <EmptyDescription>
              {t("screen.notOnGitHubDescription")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={closePullRequest}>
              {t("screen.back")}
            </Button>
          </EmptyContent>
        </Empty>
      )
    case "shown":
      return shown.file === null ? (
        <PullRequestOverview
          // Another pull request starts from its own state.
          key={shown.target.number}
          target={shown.target}
          onClose={closePullRequest}
        />
      ) : (
        <PullRequestFileDiff
          key={`${shown.target.number}:${shown.file}`}
          target={shown.target}
          path={shown.file}
          onClose={closeFile}
        />
      )
    default:
      return assertNever(shown)
  }
}
