import { GitBranchIcon, GitCommitHorizontalIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { Button } from "@/shared/ui/components/ui/button"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import { shortSha, type Head } from "../../domain/repository"
import { useActiveTab, useRepository } from "../hooks/use-repository"

/**
 * The toolbar's branch control: what HEAD points at in the repository
 * shown. It only says, focusable, so its tooltip can be read: branches are
 * switched from the sidebar.
 */
export function HeadSelector() {
  const { t } = useTranslation(["repositories", "common"])
  const activeTab = useActiveTab()
  const repository = useRepository(activeTab)

  const head = repository.data?.ok === true ? repository.data.value.head : null
  const reading = activeTab !== null && repository.isPending

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            disabled
            focusableWhenDisabled
            // Gives way first when the window is narrow; the tooltip
            // names the whole head.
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
        }
      />
      <TooltipContent>
        <div className="flex max-w-64 flex-col gap-1">
          {head !== null && <HeadHint head={head} />}
          <p>
            {activeTab === null
              ? t("toolbar.needsRepository", { ns: "common" })
              : t("head.switchHint")}
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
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

/** The full text, since the label may be truncated. */
function HeadHint({ head }: { readonly head: Head }) {
  const { t } = useTranslation("repositories")
  switch (head.kind) {
    case "branch":
      return <p>{head.name}</p>
    case "detached":
      return <p>{t("head.detachedHint", { sha: head.sha })}</p>
    case "unborn":
      return <p>{t("head.unbornHint", { branch: head.branch })}</p>
    default:
      return assertNever(head)
  }
}
