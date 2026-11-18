import {
  FileDiffIcon,
  FileMinusIcon,
  FilePenIcon,
  FilePlusIcon,
  FileSymlinkIcon,
  FilesIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { cn } from "@/shared/ui/lib/utils"

import type { FileStatus } from "../../domain/commit-detail"

function iconOf(status: FileStatus) {
  switch (status) {
    case "added":
      return { Icon: FilePlusIcon, tone: "text-diff-addition-strong" }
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
    default:
      return assertNever(status)
  }
}

/** A changed file's status, as an icon whose name says it. */
export function FileStatusIcon({ status }: { readonly status: FileStatus }) {
  const { t } = useTranslation("history")
  const { Icon, tone } = iconOf(status)
  return (
    <Icon
      role="img"
      aria-label={t(`detail.status.${status}`)}
      className={cn("size-4 shrink-0", tone)}
    />
  )
}
