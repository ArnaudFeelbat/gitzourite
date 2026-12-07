import { GitBranchIcon, GitCommitHorizontalIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { Button } from "@/shared/ui/components/ui/button"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"

import { shortSha, type Head } from "../../domain/repository"
import { useActiveTab, useRepository } from "../hooks/use-repository"

/**
 * The toolbar's branch control: what HEAD points at in the repository
 * shown. It only says, disabled yet focusable like the toolbar's other
 * controls: branches are switched from the sidebar.
 */
export function HeadSelector() {
  const { t } = useTranslation("repositories")
  const activeTab = useActiveTab()
  const repository = useRepository(activeTab)

  const head = repository.data?.ok === true ? repository.data.value.head : null
  const reading = activeTab !== null && repository.isPending

  return (
    <Button
      variant="outline"
      disabled
      focusableWhenDisabled
      // Gives way first when the window is narrow.
      className="max-w-56 min-w-0 shrink"
    >
      {head?.kind === "detached" ? (
        <GitCommitHorizontalIcon />
      ) : (
        <GitBranchIcon />
      )}
      {reading ? (
        <Skeleton aria-label={t("head.reading")} className="h-3 w-16" />
      ) : (
        <span className="truncate">
          {head === null ? t("head.none") : <HeadLabel head={head} />}
        </span>
      )}
    </Button>
  )
}

function HeadLabel({ head }: { readonly head: Head }) {
  const { t } = useTranslation("repositories")
  switch (head.kind) {
    case "branch":
      return head.name
    case "detached":
      return t("head.detached", { sha: shortSha(head.sha) })
    case "unborn":
      return head.branch
    default:
      return assertNever(head)
  }
}
