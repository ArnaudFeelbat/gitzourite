import { useTranslation } from "react-i18next"

import type { GatewayError } from "@/shared/application"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"

import { useGitHubErrorText } from "../hooks/github-error-text"
import { GatewayDetails } from "./gateway-details"

interface ReadFailureProps {
  readonly title: string
  readonly error: GatewayError
  /** What to say instead of GitHub's sentence when it is not found. */
  readonly notFound?: string
  readonly onRetry: () => void
}

/**
 * A read of the pull request that failed: why, a way to try again (but for
 * what does not exist, which trying again will not bring), and what GitHub
 * said.
 */
export function ReadFailure({
  title,
  error,
  notFound,
  onRetry,
}: ReadFailureProps) {
  const { t } = useTranslation("pullRequests")
  const gitHubErrorText = useGitHubErrorText()
  const missing = error.kind === "not-found" && notFound !== undefined
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyTitle>
          <h2>{title}</h2>
        </EmptyTitle>
        <EmptyDescription>
          {missing ? notFound : gitHubErrorText(error.kind)}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {!missing && (
          <Button variant="outline" onClick={onRetry}>
            {t("screen.retry")}
          </Button>
        )}
        {error.details !== null && <GatewayDetails details={error.details} />}
      </EmptyContent>
    </Empty>
  )
}

/** A part of the detail that failed while the rest shows: one line and a retry. */
export function PartFailure({
  text,
  error,
  onRetry,
}: {
  readonly text: string
  readonly error: GatewayError
  readonly onRetry: () => void
}) {
  const { t } = useTranslation("pullRequests")
  const gitHubErrorText = useGitHubErrorText()
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p>{text}</p>
      <p className="text-muted-foreground">{gitHubErrorText(error.kind)}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("screen.retry")}
      </Button>
    </div>
  )
}
