import { CherryIcon, Undo2Icon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseCommitSha } from "@/modules/history"
import type { Head } from "@/modules/repositories"
import { useActiveRepository } from "@/modules/repositories"
import type {
  CommitMenuActions,
  CommitMenuSubject,
} from "@/shared/ui/hooks/use-commit-menu-actions"
import type { MenuAction } from "@/shared/ui/lib/menu-action"

import type { OperationStatus } from "../../domain/operation"
import type { PickedCommit } from "../components/cherry-pick-dialog"
import { currentBranchOf, intoLabel } from "../components/current-branch"
import { operationInProgressText } from "../components/operation-text"
import {
  useIntegrationActions,
  type IntegrationActions,
} from "./use-integration-actions"
import { useOperationStatus } from "./use-integration"

type Translate = ReturnType<typeof useTranslation<"integration">>["t"]

const IDLE: OperationStatus = { kind: "idle", conflicts: [] }

/** Why nothing can be applied onto HEAD now; null when something can. */
function headBlocked(
  head: Head,
  status: OperationStatus,
  t: Translate
): string | null {
  if (head.kind === "unborn") {
    return t("blocked.unborn")
  }
  return status.kind === "in-progress"
    ? operationInProgressText(status.operation, t)
    : null
}

/**
 * "Revert this commit", for one commit; a merge commit is reverted against
 * its first parent, the branch it was merged into, which its label says.
 */
function revertAction(
  [commit]: readonly PickedCommit[],
  blocked: string | null,
  actions: IntegrationActions,
  t: Translate
): MenuAction | null {
  if (commit === undefined) {
    return null
  }
  return {
    kind: "action",
    id: "integration:revert",
    label: commit.parents.length > 1 ? t("menu.revertMerge") : t("menu.revert"),
    icon: Undo2Icon,
    disabledReason: blocked ?? (actions.reverting ? t("revert.running") : null),
    run: () => {
      actions.revert(commit.sha)
    },
  }
}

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
 * graph: cherry-picking them onto HEAD, and reverting one alone. Each
 * stays listed while it cannot run, with the reason. Whether HEAD holds
 * them, or still holds their changes, is left to git, which says so: the
 * graph's selection does not know it cheaply.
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
    const blocked = headBlocked(head, status, t)
    const disabledReason =
      blocked ??
      (commits.some(({ parents }) => parents.length > 1)
        ? t("cherryPick.mergeCommit")
        : null)
    const revert =
      commits.length === 1 ? revertAction(commits, blocked, actions, t) : null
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
      ...(revert === null ? [] : [revert]),
    ]
  }
}
