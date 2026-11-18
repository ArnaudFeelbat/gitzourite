import { GitMergeIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseBranchName } from "@/modules/branches"
import { useActiveRepository } from "@/modules/repositories"
import type {
  BranchMenuActions,
  BranchMenuSubject,
} from "@/shared/ui/hooks/use-branch-menu-actions"
import type { MenuAction } from "@/shared/ui/lib/menu-action"

import {
  mergeBlocker,
  mergeSourceLabel,
  type MergeSource,
} from "../../domain/merge"
import type { OperationStatus } from "../../domain/operation"
import { currentBranchOf, intoLabel } from "../components/current-branch"
import { blockerText } from "../components/operation-text"
import { useIntegrationActions } from "./use-integration-actions"
import { useOperationStatus } from "./use-integration"

const IDLE: OperationStatus = { kind: "idle", conflicts: [] }

/** The branch of a menu as a merge source; null for a name git refuses. */
function mergeSourceOf(branch: BranchMenuSubject): MergeSource | null {
  const name = parseBranchName(branch.name)
  if (name === null) {
    return null
  }
  return branch.kind === "local"
    ? { kind: "local", name }
    : { kind: "remote", remote: branch.remote, name }
}

/**
 * What the integration adds to a branch's menu: merging it into the branch
 * checked out, disabled with the reason when it is that branch or while an
 * operation is in progress.
 */
export function useIntegrationBranchMenuActions(): BranchMenuActions {
  const { t } = useTranslation("integration")
  const repository = useActiveRepository()
  const status = useOperationStatus(repository?.path ?? null).data ?? IDLE
  const actions = useIntegrationActions()

  return (branch) => {
    const source = mergeSourceOf(branch)
    if (repository === null || source === null) {
      return []
    }
    const { head } = repository
    const into = currentBranchOf(head)
    const blocker = mergeBlocker({ head: into, source, operation: status })
    const merge: MenuAction = {
      id: "integration:merge",
      label: t("menu.merge", {
        source: mergeSourceLabel(source),
        into: intoLabel(into),
      }),
      icon: GitMergeIcon,
      disabledReason:
        head.kind === "unborn"
          ? t("blocked.unborn")
          : blocker === null
            ? null
            : blockerText(blocker, status, source, t),
      run: () => {
        actions.startMerge(source)
      },
    }
    return [merge]
  }
}
