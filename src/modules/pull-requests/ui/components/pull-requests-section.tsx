import { useId } from "react"
import { useTranslation } from "react-i18next"

import { useActiveRepository, type Repository } from "@/modules/repositories"
import type { GatewayError } from "@/shared/application"
import { assertNever } from "@/shared/domain"
import { Button } from "@/shared/ui/components/ui/button"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { TokenSource } from "../../domain/credentials"
import { useGitHubErrorText } from "../hooks/github-error-text"
import { useAccountActions } from "../hooks/use-account-actions"
import { useGitHubAccountOf } from "../hooks/use-github-account"
import { useListSection } from "../hooks/use-list-focus"
import { useOpenPullRequest } from "../hooks/use-open-pull-request"
import { usePullRequestListing } from "../hooks/use-pull-request-listing"
import { CommandLine, GH_LOGOUT } from "./command-line"
import { GatewayDetails } from "./gateway-details"
import { PullRequestList } from "./pull-request-list"

const SKELETON_ROWS = 3

/**
 * The sidebar's open pull requests, below the branches, or why there are
 * none to show: no `origin`, one not on GitHub, no token, or GitHub
 * failing; and, once signed in, through what.
 */
export function PullRequestsSection() {
  const { t } = useTranslation("pullRequests")
  const repository = useActiveRepository()
  const section = useListSection()
  const headingId = useId()
  const account = useGitHubAccountOf(repository?.path ?? null)

  return (
    <section
      ref={section}
      aria-labelledby={headingId}
      // Focusable, so the palette can bring the keyboard here even when
      // nothing is listed.
      tabIndex={-1}
      className="flex flex-col gap-2 outline-none"
    >
      <h2
        id={headingId}
        className="px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {t("section.label")}
      </h2>
      {repository !== null && <SectionBody repository={repository} />}
      {account?.kind === "signed-in" && <AccountLine source={account.source} />}
    </section>
  )
}

function SectionBody({ repository }: { readonly repository: Repository }) {
  const { t } = useTranslation("pullRequests")
  const { listing, retry } = usePullRequestListing(repository.path)
  const { open, openPullRequest } = useOpenPullRequest()

  switch (listing.kind) {
    case "reading":
      return (
        <div
          role="status"
          aria-label={t("section.reading")}
          className="flex flex-col gap-1.5 px-3"
        >
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <Skeleton key={index} className="h-9 w-full" />
          ))}
        </div>
      )
    case "origin-failed":
      return (
        <Failure
          title={t("section.originFailed")}
          error={listing.error}
          onRetry={retry}
          common
        />
      )
    case "no-origin":
      return <Note text={t("section.noOrigin")} />
    case "other-host":
      return <Note text={t("section.otherHost")} />
    case "signed-out":
      return <SignedOut />
    case "failed":
      return (
        <Failure
          title={t("section.failed")}
          error={listing.error}
          onRetry={retry}
          // GitHub refused the token: offer another.
          reconnect={listing.error.kind === "unauthorized"}
        />
      )
    case "listed":
      return listing.pullRequests.length === 0 ? (
        <Note
          text={t("section.empty", {
            repository: `${listing.gitHub.owner}/${listing.gitHub.name}`,
          })}
        />
      ) : (
        <PullRequestList
          pullRequests={listing.pullRequests}
          openNumber={open?.repository === repository.path ? open.number : null}
          onOpen={(number) => {
            openPullRequest(repository.path, number)
          }}
        />
      )
    default:
      return assertNever(listing)
  }
}

/** No token: why nothing is listed, and the way to give one. */
function SignedOut() {
  const { t } = useTranslation("pullRequests")
  const { connect } = useAccountActions()
  return (
    <div className="flex flex-col items-start gap-2 px-3">
      <p className="text-muted-foreground">{t("section.signedOut")}</p>
      <Button
        variant="outline"
        size="sm"
        onClick={(event) => {
          connect(event.currentTarget)
        }}
      >
        {t("account.connect")}
      </Button>
    </div>
  )
}

/**
 * Through what the app calls GitHub. Only a pasted token can be forgotten
 * from here: `gh`'s login is `gh`'s, and is ended in a terminal.
 */
function AccountLine({ source }: { readonly source: TokenSource }) {
  const { t } = useTranslation("pullRequests")
  const { forget } = useAccountActions()
  switch (source) {
    case "gh":
      return (
        <div className="flex flex-col gap-1 px-3 text-xs text-muted-foreground">
          <p>{t("account.throughGh")}</p>
          <p>
            {t("account.ghSignOut")} <CommandLine command={GH_LOGOUT} />
          </p>
        </div>
      )
    case "keychain":
      return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 text-xs text-muted-foreground">
          <p>{t("account.throughKeychain")}</p>
          <Button
            variant="ghost"
            size="xs"
            onClick={(event) => {
              forget(event.currentTarget)
            }}
          >
            {t("account.forget")}
          </Button>
        </div>
      )
    default:
      return assertNever(source)
  }
}

function Note({ text }: { readonly text: string }) {
  return <p className="px-3 text-muted-foreground">{text}</p>
}

interface FailureProps {
  readonly title: string
  readonly error: GatewayError
  readonly onRetry: () => void
  /** The failure is git's or the app's, not GitHub's. */
  readonly common?: boolean
  /** Offers the "Connect to GitHub" dialog beside the retry. */
  readonly reconnect?: boolean
}

function Failure({
  title,
  error,
  onRetry,
  common = false,
  reconnect = false,
}: FailureProps) {
  const { t } = useTranslation(["pullRequests", "common"])
  const { connect } = useAccountActions()
  const gitHubErrorText = useGitHubErrorText()
  const titleId = useId()
  return (
    // Polite: GitHub out of reach is news, not an emergency, and it shows
    // in every repository while the network is down.
    <div
      role="status"
      aria-labelledby={titleId}
      className="flex flex-col items-start gap-2 px-3"
    >
      <p id={titleId}>{title}</p>
      <p className="text-muted-foreground">
        {common
          ? t(gatewayErrorTextKey(error.kind), { ns: "common" })
          : gitHubErrorText(error.kind)}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("section.retry")}
        </Button>
        {reconnect && (
          <Button
            variant="outline"
            size="sm"
            onClick={(event) => {
              connect(event.currentTarget)
            }}
          >
            {t("account.reconnect")}
          </Button>
        )}
      </div>
      {error.details !== null && <GatewayDetails details={error.details} />}
    </div>
  )
}
