import { ArrowDownToLineIcon, GitMergeIcon } from "lucide-react"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { parseBranchName, remoteBranchLabel } from "@/modules/branches"
import { useActiveRepository, type Head } from "@/modules/repositories"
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
import {
  blockerText,
  operationInProgressText,
} from "../components/operation-text"
import {
  useIntegrationActions,
  type IntegrationActions,
  type PullIntoStart,
} from "./use-integration-actions"
import { useOperationStatus } from "./use-integration"

type Translate = TFunction<"integration">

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

/** What the menu needs of the window's state, read once per render. */
interface MenuContext {
  readonly head: Head
  readonly status: OperationStatus
  readonly actions: IntegrationActions
  readonly t: Translate
}

/**
 * What the integration adds to a branch's menu: merging it into the branch
 * checked out, and pulling its remote branch into it, or it into the
 * branch checked out. Each stays listed while it cannot run, with the
 * reason.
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
    const context: MenuContext = { head: repository.head, status, actions, t }
    const pull = pullAction(branch, source, context)
    return [mergeAction(source, context), ...(pull === null ? [] : [pull])]
  }
}

function mergeAction(
  source: MergeSource,
  { head, status, actions, t }: MenuContext
): MenuAction {
  const into = currentBranchOf(head)
  const blocker = mergeBlocker({ head: into, source, operation: status })
  return {
    kind: "action",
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
}

/**
 * "Pull origin/Y into X" for a local X tracking origin/Y; "Pull origin/Y
 * into <current>" for a remote branch. None for a local branch that tracks
 * nothing.
 */
function pullAction(
  branch: BranchMenuSubject,
  source: MergeSource,
  context: MenuContext
): MenuAction | null {
  const { head, t } = context
  if (branch.kind === "local") {
    const name =
      branch.upstream === null ? null : parseBranchName(branch.upstream.name)
    if (branch.upstream === null || name === null) {
      return null
    }
    return pullIntoAction(
      {
        remote: branch.upstream.remote,
        name,
        into: source.name,
        intoCheckedOut: branch.isHead,
      },
      context
    )
  }
  const into = currentBranchOf(head)
  if (into === null) {
    return {
      kind: "action",
      id: "integration:pull",
      label: t("menu.pullIntoCurrent", { from: mergeSourceLabel(source) }),
      icon: ArrowDownToLineIcon,
      disabledReason:
        head.kind === "unborn" ? t("blocked.unborn") : t("pull.detached"),
      run: () => undefined,
    }
  }
  return pullIntoAction(
    { remote: branch.remote, name: source.name, into, intoCheckedOut: true },
    context
  )
}

function pullIntoAction(pull: PullIntoStart, context: MenuContext): MenuAction {
  const { actions, t } = context
  const from = remoteBranchLabel(pull)
  return {
    kind: "action",
    id: "integration:pull",
    label: pull.intoCheckedOut
      ? t("menu.pullInto", { from, into: pull.into })
      : t("menu.pullIntoFastForward", { from, into: pull.into }),
    icon: ArrowDownToLineIcon,
    disabledReason: pullBlocker(pull, context),
    run: () => {
      actions.startPullInto(pull)
    },
  }
}

/** Why the pull cannot run now, or null. */
function pullBlocker(
  pull: PullIntoStart,
  { status, actions, t }: MenuContext
): string | null {
  if (actions.pulling) {
    return t("pull.running")
  }
  // A branch not checked out is moved without the work tree, which an
  // operation in progress leaves alone.
  if (pull.intoCheckedOut && status.kind === "in-progress") {
    return operationInProgressText(status.operation, t)
  }
  return null
}
