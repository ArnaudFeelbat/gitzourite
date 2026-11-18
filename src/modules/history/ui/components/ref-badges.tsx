import {
  CloudIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  TagIcon,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { Badge } from "@/shared/ui/components/ui/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import type { RefLabel } from "../../domain/refs"

/** Beyond this many labels on a row, the rest fold into "+N". */
const VISIBLE_LABELS = 3

interface LabelLook {
  readonly text: string
  /** What it is, whole: the tooltip and what a screen reader says. */
  readonly description: string
  readonly Icon: LucideIcon
  readonly variant: "default" | "secondary" | "outline"
}

function useLabelLook(): (label: RefLabel) => LabelLook {
  const { t } = useTranslation("history")
  return (label) => {
    switch (label.kind) {
      case "head-branch":
        return {
          text: label.name,
          description: t("refs.headBranch", { name: label.name }),
          Icon: GitBranchIcon,
          variant: "default",
        }
      case "detached-head":
        return {
          text: t("refs.head"),
          description: t("refs.detachedHead"),
          Icon: GitCommitHorizontalIcon,
          variant: "default",
        }
      case "local-branch":
        return {
          text: label.name,
          description: t("refs.localBranch", { name: label.name }),
          Icon: GitBranchIcon,
          variant: "outline",
        }
      case "remote-branch":
        return {
          text: label.name,
          description: t("refs.remoteBranch", { name: label.name }),
          Icon: CloudIcon,
          variant: "secondary",
        }
      case "tag":
        return {
          text: label.name,
          description: t("refs.tag", { name: label.name }),
          Icon: TagIcon,
          variant: "outline",
        }
      default:
        return assertNever(label)
    }
  }
}

/** A commit's branches and tags, HEAD first, as GitKraken shows them. */
export function RefBadges({
  labels,
}: {
  readonly labels: readonly RefLabel[]
}) {
  const { t } = useTranslation("history")
  const lookOf = useLabelLook()
  if (labels.length === 0) {
    return null
  }
  const looks = labels.map(lookOf)
  const shown = looks.slice(0, VISIBLE_LABELS)
  const folded = looks.slice(VISIBLE_LABELS)
  return (
    <span className="flex shrink-0 items-center gap-1">
      {shown.map((look) => (
        <Tooltip key={look.description}>
          <TooltipTrigger
            render={<Badge variant={look.variant} className="max-w-36" />}
          >
            <look.Icon data-icon="inline-start" />
            <span aria-hidden className="truncate">
              {look.text}
            </span>
            <span className="sr-only">{look.description}</span>
          </TooltipTrigger>
          <TooltipContent>{look.description}</TooltipContent>
        </Tooltip>
      ))}
      {folded.length > 0 && (
        <Tooltip>
          <TooltipTrigger render={<Badge variant="outline" />}>
            <span aria-hidden>{t("refs.more", { count: folded.length })}</span>
            <span className="sr-only">
              {folded.map(({ description }) => description).join(", ")}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <ul>
              {folded.map(({ description }) => (
                <li key={description}>{description}</li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  )
}
