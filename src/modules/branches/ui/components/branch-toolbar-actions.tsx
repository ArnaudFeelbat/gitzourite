import type { ParseKeys } from "i18next"
import {
  ArrowUpFromLineIcon,
  CloudDownloadIcon,
  GitBranchPlusIcon,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository, type Head } from "@/modules/repositories"
import { assertNever } from "@/shared/domain"
import { Button } from "@/shared/ui/components/ui/button"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import { parseBranchName, type BranchName } from "../../domain/branch-name"
import { useBranchActions } from "../hooks/use-branch-actions"
import { headStart } from "./head-start"

/** The branch HEAD is on, or why there is none to push or branch from. */
type HeadBranch =
  | { readonly kind: "branch"; readonly name: BranchName }
  | { readonly kind: "none"; readonly reason: "detached" | "unborn" | "closed" }

function headBranchOf(head: Head | null): HeadBranch {
  if (head === null) {
    return { kind: "none", reason: "closed" }
  }
  switch (head.kind) {
    case "branch": {
      const name = parseBranchName(head.name)
      return name === null
        ? { kind: "none", reason: "detached" }
        : { kind: "branch", name }
    }
    case "detached":
      return { kind: "none", reason: "detached" }
    case "unborn":
      return { kind: "none", reason: "unborn" }
    default:
      return assertNever(head)
  }
}

interface ToolbarActionProps {
  readonly label: string
  readonly hint: string
  readonly Icon: LucideIcon
  readonly running: boolean
  /** Why it does nothing now; null when it can run. */
  readonly reason: string | null
  readonly onRun: () => void
}

/**
 * A toolbar button that shows it runs and cannot be sent twice; disabled,
 * it stays focusable and its tooltip says why.
 */
function ToolbarAction({
  label,
  hint,
  Icon,
  running,
  reason,
  onRun,
}: ToolbarActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            disabled={reason !== null || running}
            focusableWhenDisabled
            onClick={onRun}
          />
        }
      >
        {running ? <Spinner aria-hidden /> : <Icon />}
        {label}
      </TooltipTrigger>
      <TooltipContent>
        <div className="flex max-w-64 flex-col gap-1">
          <p>{hint}</p>
          {reason !== null && <p>{reason}</p>}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

const NO_BRANCH_REASONS: Readonly<
  Record<"detached" | "unborn", ParseKeys<"branches">>
> = {
  detached: "toolbar.detached",
  unborn: "toolbar.unborn",
}

/** The toolbar's Push, Branch and Fetch, in GitKraken's order. */
export function BranchToolbarActions() {
  const { t } = useTranslation(["branches", "common"])
  const repository = useActiveRepository()
  const actions = useBranchActions()
  const head = headBranchOf(repository?.head ?? null)

  const closed = t("toolbar.needsRepository", { ns: "common" })
  const noBranch =
    head.kind === "branch"
      ? null
      : head.reason === "closed"
        ? closed
        : t(NO_BRANCH_REASONS[head.reason])
  const start = repository === null ? null : headStart(repository.head, t)

  return (
    <>
      <ToolbarAction
        label={t("toolbar.push", { ns: "common" })}
        hint={t("toolbar.pushHint", { ns: "common" })}
        Icon={ArrowUpFromLineIcon}
        running={actions.pushing}
        reason={noBranch}
        onRun={() => {
          if (head.kind === "branch") {
            actions.push(head.name)
          }
        }}
      />
      <ToolbarAction
        label={t("toolbar.branchAction", { ns: "common" })}
        hint={t("toolbar.branchHint", { ns: "common" })}
        Icon={GitBranchPlusIcon}
        running={false}
        reason={
          start === null
            ? head.kind === "none" && head.reason === "unborn"
              ? t("toolbar.unborn")
              : closed
            : null
        }
        onRun={() => {
          if (start !== null) {
            actions.startCreate(start)
          }
        }}
      />
      <ToolbarAction
        label={t("toolbar.fetch", { ns: "common" })}
        hint={t("toolbar.fetchHint", { ns: "common" })}
        Icon={CloudDownloadIcon}
        running={actions.fetching}
        reason={repository === null ? closed : null}
        onRun={actions.fetch}
      />
    </>
  )
}
