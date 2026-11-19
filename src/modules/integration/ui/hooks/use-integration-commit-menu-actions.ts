import { CherryIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseCommitSha } from "@/modules/history"
import { useActiveRepository } from "@/modules/repositories"
import type {
  CommitMenuActions,
  CommitMenuSubject,
} from "@/shared/ui/hooks/use-commit-menu-actions"

import type { OperationStatus } from "../../domain/operation"
import type { PickedCommit } from "../components/cherry-pick-dialog"
import { currentBranchOf, intoLabel } from "../components/current-branch"
import { operationInProgressText } from "../components/operation-text"
import { useIntegrationActions } from "./use-integration-actions"
import { useOperationStatus } from "./use-integration"

const IDLE: OperationStatus = { kind: "idle", conflicts: [] }

/** The menu's commits with their ids parsed; null if one is no commit id. */
function pickedCommitsOf({
  commits,
}: CommitMenuSubject): readonly PickedCommit[] | null {
  const picked: PickedCommit[] = []
  for (const { sha, subject, parents, committedAt } of commits) {
    const parsed = parseCommitSha(sha)
    const parentShas = parents.map(parseCommitSha)
    if (parsed === null || parentShas.includes(null)) {
      return null
    }
    picked.push({
      sha: parsed,
      subject,
      parents: parentShas.filter((parent) => parent !== null),
      committedAt,
    })
  }
  return picked
}

/**
 * What the integration adds to the menu of the commits selected in the
 * graph: cherry-picking them onto HEAD. It stays listed while it cannot
 * run, with the reason. Whether HEAD holds them already is left to git,
 * which says so: the graph's selection does not know it cheaply.
 */
export function useIntegrationCommitMenuActions(): CommitMenuActions {
  const { t } = useTranslation("integration")
  const repository = useActiveRepository()
  const status = useOperationStatus(repository?.path ?? null).data ?? IDLE
  const actions = useIntegrationActions()

  return (selection) => {
    const commits = pickedCommitsOf(selection)
    if (repository === null || commits === null) {
      return []
    }
    const { head } = repository
    const disabledReason =
      head.kind === "unborn"
        ? t("blocked.unborn")
        : status.kind === "in-progress"
          ? operationInProgressText(status.operation, t)
          : commits.some(({ parents }) => parents.length > 1)
            ? t("cherryPick.mergeCommit")
            : null
    return [
      {
        kind: "action",
        id: "integration:cherry-pick",
        label: t("menu.cherryPick", {
          into: intoLabel(currentBranchOf(head)),
        }),
        icon: CherryIcon,
        disabledReason,
        run: () => {
          actions.startCherryPick(commits)
        },
      },
    ]
  }
}
