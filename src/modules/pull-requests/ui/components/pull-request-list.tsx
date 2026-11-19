import { useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"

import { TruncatedText } from "@/shared/ui/components/truncated-text"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"

import type {
  PullRequestNumber,
  PullRequestSummary,
} from "../../domain/pull-request"
import { AuthorAvatar } from "./author-avatar"

interface PullRequestListProps {
  readonly pullRequests: readonly PullRequestSummary[]
  /** The one shown in the centre panel, if it is listed. */
  readonly openNumber: PullRequestNumber | null
  readonly onOpen: (number: PullRequestNumber) => void
}

/** Keys that move the focus along the list, and where to. */
function targetIndex(
  key: string,
  current: number,
  last: number
): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(current + 1, last)
    case "ArrowUp":
      return Math.max(current - 1, 0)
    case "Home":
      return 0
    case "End":
      return last
    default:
      return null
  }
}

/**
 * The open pull requests, one Tab stop for the whole list: the arrows,
 * Home and End move along it, Enter or Space opens the one focused.
 */
export function PullRequestList({
  pullRequests,
  openNumber,
  onOpen,
}: PullRequestListProps) {
  const { t } = useTranslation("pullRequests")
  const [focused, setFocused] = useState<PullRequestNumber | null>(null)
  const stop =
    [focused, openNumber].find((number) =>
      pullRequests.some((pullRequest) => pullRequest.number === number)
    ) ??
    pullRequests[0]?.number ??
    null

  const moveFocus = (event: KeyboardEvent<HTMLUListElement>) => {
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        "[data-pull-request]"
      ),
    ]
    const current = buttons.findIndex(
      (button) => button === document.activeElement
    )
    const target = targetIndex(event.key, current, buttons.length - 1)
    if (current === -1 || target === null) {
      return
    }
    event.preventDefault()
    buttons[target]?.focus()
  }

  return (
    <ul
      aria-label={t("section.list")}
      onKeyDown={moveFocus}
      className="flex flex-col px-1"
    >
      {pullRequests.map((pullRequest) => (
        <li key={pullRequest.number}>
          <PullRequestRow
            pullRequest={pullRequest}
            isOpen={pullRequest.number === openNumber}
            isStop={pullRequest.number === stop}
            onFocus={() => {
              setFocused(pullRequest.number)
            }}
            onOpen={() => {
              onOpen(pullRequest.number)
            }}
          />
        </li>
      ))}
    </ul>
  )
}

interface PullRequestRowProps {
  readonly pullRequest: PullRequestSummary
  readonly isOpen: boolean
  /** The list's one Tab stop. */
  readonly isStop: boolean
  readonly onFocus: () => void
  readonly onOpen: () => void
}

function PullRequestRow({
  pullRequest,
  isOpen,
  isStop,
  onFocus,
  onOpen,
}: PullRequestRowProps) {
  const { t } = useTranslation("pullRequests")
  const { number, title, author, source, target, draft } = pullRequest
  const label = {
    number,
    title,
    author: author?.login ?? t("author.deleted"),
    source: source.branch,
    target,
  }
  return (
    <Button
      variant="ghost"
      data-pull-request=""
      data-list-stop={isStop ? "" : undefined}
      tabIndex={isStop ? 0 : -1}
      aria-current={isOpen ? "true" : undefined}
      aria-label={
        draft ? t("section.rowDraft", label) : t("section.row", label)
      }
      onFocus={onFocus}
      onClick={onOpen}
      className="h-auto w-full min-w-0 justify-start gap-2 px-2 py-1.5 text-left font-normal aria-[current=true]:bg-muted"
    >
      <AuthorAvatar author={author} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            #{number}
          </span>
          <TruncatedText text={title} className="text-sm" />
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <TruncatedText
            text={t("section.branches", {
              source: source.branch,
              target,
            })}
            className="font-mono text-xs text-muted-foreground"
          />
          {draft && (
            <Badge variant="outline" className="h-4 px-1.5 text-[0.65rem]">
              {t("section.draft")}
            </Badge>
          )}
        </span>
      </span>
    </Button>
  )
}
