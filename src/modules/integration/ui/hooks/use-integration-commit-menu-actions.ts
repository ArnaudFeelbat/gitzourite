import { CherryIcon, PencilIcon, Undo2Icon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseCommitSha } from "@/modules/history"
import type { Head } from "@/modules/repositories"
import { useActiveRepository } from "@/modules/repositories"
import type {
  CommitMenuActions,
  CommitMenuSubject,
} from "@/shared/ui/hooks/use-commit-menu-actions"
import { assertNever } from "@/shared/domain"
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

/** Why the message of `commit` cannot be edited; null when it may be. */
function rewordBlocked(
  commit: PickedCommit,
  head: Head,
  status: OperationStatus,
  t: Translate
): string | null {
  switch (head.kind) {
    case "unborn":
      return t("blocked.unborn")
    case "detached":
      return t("reword.refusal.detachedHead")
    case "branch":
      break
    default:
      return assertNever(head)
  }
  if (status.kind === "in-progress") {
    return operationInProgressText(status.operation, t)
  }
  return commit.parents.length > 1 ? t("reword.mergeCommit") : null
}

/**
 * "Edit commit message…", for one commit. Whether the commit is on the
 * branch's own line, with no merge above it, is git's to say when the
 * dialog opens: the graph's selection does not know it.
 */
function rewordAction(
  [commit]: readonly PickedCommit[],
  head: Head,
  status: OperationStatus,
  actions: IntegrationActions,
  t: Translate
): MenuAction | null {
  if (commit === undefined) {
    return null
  }
  return {
    kind: "action",
    id: "integration:reword",
    label: t("menu.reword"),
    icon: PencilIcon,
    disabledReason: rewordBlocked(commit, head, status, t),
    run: () => {
      actions.startReword(commit.sha)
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
 * graph: cherry-picking them onto HEAD, and reverting one alone or
 * editing its message. Each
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
    const single = commits.length === 1
    const revert = single ? revertAction(commits, blocked, actions, t) : null
    const reword = single
      ? rewordAction(commits, head, status, actions, t)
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
      ...(revert === null ? [] : [revert]),
      ...(reword === null ? [] : [reword]),
    ]
  }
}
