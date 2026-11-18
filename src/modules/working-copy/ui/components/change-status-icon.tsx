import {
  FileDiffIcon,
  FileMinusIcon,
  FilePenIcon,
  FilePlusIcon,
  FileQuestionMarkIcon,
  FileSymlinkIcon,
  FileWarningIcon,
  FilesIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { cn } from "@/shared/ui/lib/utils"

import type { ChangeStatus } from "../../domain/working-copy-status"

/** A change's status, or the unmerged state of a conflicted file. */
export type ShownStatus = ChangeStatus | "conflicted"

function iconOf(status: ShownStatus) {
  switch (status) {
    case "added":
      return { Icon: FilePlusIcon, tone: "text-diff-addition-strong" }
    case "untracked":
      return { Icon: FileQuestionMarkIcon, tone: "text-diff-addition-strong" }
    case "deleted":
      return { Icon: FileMinusIcon, tone: "text-diff-deletion-strong" }
    case "modified":
      return { Icon: FilePenIcon, tone: "text-muted-foreground" }
    case "renamed":
      return { Icon: FileSymlinkIcon, tone: "text-muted-foreground" }
    case "copied":
      return { Icon: FilesIcon, tone: "text-muted-foreground" }
    case "type-changed":
      return { Icon: FileDiffIcon, tone: "text-muted-foreground" }
    case "conflicted":
      return { Icon: FileWarningIcon, tone: "text-destructive" }
    default:
      return assertNever(status)
  }
}

/** A file's status as an icon whose name says it. */
export function ChangeStatusIcon({ status }: { readonly status: ShownStatus }) {
  const { t } = useTranslation("workingCopy")
  const { Icon, tone } = iconOf(status)
  return (
    <Icon
      role="img"
      aria-label={t(`status.${status}`)}
      className={cn("size-4 shrink-0", tone)}
    />
  )
}
