import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleMinusIcon,
  CircleSlashIcon,
  CircleXIcon,
  FileDiffIcon,
  FileIcon,
  FileMinusIcon,
  FilePenIcon,
  FilePlusIcon,
  FileSymlinkIcon,
  FilesIcon,
  MessageSquareIcon,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { cn } from "@/shared/ui/lib/utils"

import type { PullRequestFileStatus } from "../../domain/changes"
import type { CheckState } from "../../domain/checks"
import type { ReviewerVerdict } from "../../domain/reviews"

interface Glyph {
  readonly Icon: LucideIcon
  readonly tone: string
}

const PASSING = "text-diff-addition-strong"
const FAILING = "text-diff-deletion-strong"
const QUIET = "text-muted-foreground"
const WAITING = "text-warning"

function checkGlyph(state: CheckState): Glyph {
  switch (state) {
    case "success":
      return { Icon: CircleCheckIcon, tone: PASSING }
    case "failure":
      return { Icon: CircleXIcon, tone: FAILING }
    case "cancelled":
      return { Icon: CircleSlashIcon, tone: FAILING }
    case "pending":
      return { Icon: CircleDotIcon, tone: WAITING }
    case "neutral":
      return { Icon: CircleMinusIcon, tone: QUIET }
    case "skipped":
      return { Icon: CircleDashedIcon, tone: QUIET }
    default:
      return assertNever(state)
  }
}

function verdictGlyph(verdict: ReviewerVerdict): Glyph {
  switch (verdict) {
    case "approved":
      return { Icon: CircleCheckIcon, tone: PASSING }
    case "changes-requested":
      return { Icon: CircleXIcon, tone: FAILING }
    case "commented":
      return { Icon: MessageSquareIcon, tone: QUIET }
    case "dismissed":
      return { Icon: CircleSlashIcon, tone: QUIET }
    case "pending":
      return { Icon: CircleDotIcon, tone: WAITING }
    default:
      return assertNever(verdict)
  }
}

function fileGlyph(status: PullRequestFileStatus): Glyph {
  switch (status) {
    case "added":
      return { Icon: FilePlusIcon, tone: PASSING }
    case "deleted":
      return { Icon: FileMinusIcon, tone: FAILING }
    case "modified":
      return { Icon: FilePenIcon, tone: QUIET }
    case "renamed":
      return { Icon: FileSymlinkIcon, tone: QUIET }
    case "copied":
      return { Icon: FilesIcon, tone: QUIET }
    case "type-changed":
      return { Icon: FileDiffIcon, tone: QUIET }
    case "unchanged":
      return { Icon: FileIcon, tone: QUIET }
    default:
      return assertNever(status)
  }
}

function GlyphIcon({
  glyph: { Icon, tone },
  label,
}: {
  readonly glyph: Glyph
  readonly label: string
}) {
  return (
    <Icon
      role="img"
      aria-label={label}
      className={cn("size-4 shrink-0", tone)}
    />
  )
}

/** A check's state, as an icon whose name says it. */
export function CheckStateIcon({ state }: { readonly state: CheckState }) {
  const { t } = useTranslation("pullRequests")
  return (
    <GlyphIcon glyph={checkGlyph(state)} label={t(`checks.state.${state}`)} />
  )
}

/** A reviewer's stand, as an icon whose name says it. */
export function VerdictIcon({
  verdict,
}: {
  readonly verdict: ReviewerVerdict
}) {
  const { t } = useTranslation("pullRequests")
  return (
    <GlyphIcon
      glyph={verdictGlyph(verdict)}
      label={t(`reviews.verdict.${verdict}`)}
    />
  )
}

/** How a pull request changes a file, as an icon whose name says it. */
export function FileStatusIcon({
  status,
}: {
  readonly status: PullRequestFileStatus
}) {
  const { t } = useTranslation("pullRequests")
  return (
    <GlyphIcon glyph={fileGlyph(status)} label={t(`files.status.${status}`)} />
  )
}
