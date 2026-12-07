import {
  ArrowUpFromLineIcon,
  CloudDownloadIcon,
  GitBranchPlusIcon,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository, type Head } from "@/modules/repositories"
import { Button } from "@/shared/ui/components/ui/button"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import { parseBranchName, type BranchName } from "../../domain/branch-name"
import { useBranchActions } from "../hooks/use-branch-actions"
import { headStart } from "./head-start"

/** The branch HEAD is on, or null when there is none to push. */
function headBranchOf(head: Head | null): BranchName | null {
  return head?.kind === "branch" ? parseBranchName(head.name) : null
}

interface ToolbarActionProps {
  readonly label: string
  readonly Icon: LucideIcon
  readonly running: boolean
  /** False when it does nothing now. */
  readonly enabled: boolean
  readonly onRun: () => void
}

/**
 * A toolbar button that shows it runs and cannot be sent twice; disabled,
 * it stays focusable.
 */
function ToolbarAction({
  label,
  Icon,
  running,
  enabled,
  onRun,
}: ToolbarActionProps) {
  return (
    <Button
      variant="ghost"
      disabled={!enabled || running}
      focusableWhenDisabled
      onClick={onRun}
    >
      {running ? <Spinner aria-hidden /> : <Icon />}
      {label}
    </Button>
  )
}

/** The toolbar's Push and Branch, in GitKraken's order. */
export function BranchToolbarActions() {
  const { t } = useTranslation(["branches", "common"])
  const repository = useActiveRepository()
  const actions = useBranchActions()
  const branch = headBranchOf(repository?.head ?? null)
  const start = repository === null ? null : headStart(repository.head, t)

  return (
    <>
      <ToolbarAction
        label={t("toolbar.push", { ns: "common" })}
        Icon={ArrowUpFromLineIcon}
        running={actions.pushing}
        enabled={branch !== null}
        onRun={() => {
          if (branch !== null) {
            actions.push(branch)
          }
        }}
      />
      <ToolbarAction
        label={t("toolbar.branchAction", { ns: "common" })}
        Icon={GitBranchPlusIcon}
        running={false}
        enabled={start !== null}
        onRun={() => {
          if (start !== null) {
            actions.startCreate(start)
          }
        }}
      />
    </>
  )
}

/** The toolbar's Fetch, which the automatic fetch shows running too. */
export function FetchToolbarAction() {
  const { t } = useTranslation("common")
  const repository = useActiveRepository()
  const actions = useBranchActions()
  return (
    <ToolbarAction
      label={t("toolbar.fetch")}
      Icon={CloudDownloadIcon}
      running={actions.fetching}
      enabled={repository !== null}
      onRun={actions.fetch}
    />
  )
}
