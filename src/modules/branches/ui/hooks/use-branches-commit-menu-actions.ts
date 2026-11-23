import {
  FileDiffIcon,
  GitBranchPlusIcon,
  GitCommitVerticalIcon,
  ListChecksIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseCommitSha, shortSha, type CommitSha } from "@/modules/history"
import { useStartRemoveWorktree } from "@/modules/repositories"
import { useContributedBranchActions } from "@/shared/ui/hooks/use-branch-menu-actions"
import type {
  CommitMenuActions,
  CommitMenuSubject,
} from "@/shared/ui/hooks/use-commit-menu-actions"
import type { MenuAction, MenuSubmenu } from "@/shared/ui/lib/menu-action"

import { parseBranchName } from "../../domain/branch-name"
import type { ResetMode } from "../../domain/operations"
import { commitBranchEntries } from "../components/commit-branch-entries"
import { useBranchActions, type BranchActions } from "./use-branch-actions"
import { useHeldWorktrees } from "./use-held-worktrees"

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

/** Why the menu's commit cannot be checked out now; null when it can. */
function commitCheckoutBlocked(
  { commits: [commit], head }: CommitMenuSubject,
  checkingOut: boolean,
  t: Translate
): string | null {
  if (commit?.isHead === true && head.kind === "detached") {
    return t("commitMenu.alreadyDetached")
  }
  return checkingOut ? t("menu.checkingOut") : null
}

const RESET_MODES: readonly {
  readonly mode: ResetMode
  readonly icon: MenuAction["icon"]
}[] = [
  { mode: "soft", icon: ListChecksIcon },
  { mode: "mixed", icon: FileDiffIcon },
  { mode: "hard", icon: TriangleAlertIcon },
]

/**
 * "Reset <branch> to this commit", with its modes in a submenu; none when
 * HEAD is on no branch. HEAD's own commit is listed, disabled: the branch
 * is there already.
 */
function resetSubmenu(
  { commits: [commit], head }: CommitMenuSubject,
  sha: CommitSha,
  actions: BranchActions,
  t: Translate
): MenuSubmenu | null {
  const branch = head.kind === "branch" ? parseBranchName(head.name) : null
  if (branch === null) {
    return null
  }
  return {
    kind: "submenu",
    id: "branches:reset",
    label: t("commitMenu.reset", { branch }),
    icon: RotateCcwIcon,
    disabledReason:
      commit?.isHead === true
        ? t("commitMenu.alreadyThere", { branch })
        : actions.resetting
          ? t("commitMenu.resetting")
          : null,
    entries: RESET_MODES.map(({ mode, icon }) => ({
      kind: "action",
      id: `branches:reset-${mode}`,
      label: t(`reset.${mode}`),
      icon,
      disabledReason: null,
      run: () => {
        actions.reset({ branch, target: sha, mode })
      },
    })),
  }
}

/**
 * What the branches add to the menu of one commit selected in the graph:
 * first what can be done with each branch pointing at it, then a branch
 * starting there, checking it out as a detached HEAD, and moving the
 * branch checked out to it. Several commits selected have no single place
 * to start from: nothing then.
 */
export function useBranchesCommitMenuActions(): CommitMenuActions {
  const { t } = useTranslation("branches")
  const actions = useBranchActions()
  const contributed = useContributedBranchActions()
  const worktrees = {
    heldIn: useHeldWorktrees(),
    startRemove: useStartRemoveWorktree(),
  }

  return (selection) => {
    const [commit] = selection.commits
    const sha = commit === undefined ? null : parseCommitSha(commit.sha)
    if (
      selection.commits.length !== 1 ||
      commit === undefined ||
      sha === null
    ) {
      return []
    }
    const reset = resetSubmenu(selection, sha, actions, t)
    const branches = commitBranchEntries(
      commit,
      contributed,
      actions,
      worktrees,
      t
    )
    return [
      ...(branches === null ? [] : [branches]),
      {
        kind: "action",
        id: "branches:create-at-commit",
        label: t("menu.create"),
        icon: GitBranchPlusIcon,
        disabledReason: null,
        run: () => {
          actions.startCreate({
            start: { kind: "commit", sha },
            label: shortSha(sha),
          })
        },
      },
      {
        kind: "action",
        id: "branches:checkout-commit",
        label: t("commitMenu.checkout"),
        icon: GitCommitVerticalIcon,
        disabledReason: commitCheckoutBlocked(
          selection,
          actions.checkingOut,
          t
        ),
        run: () => {
          actions.checkoutCommit(sha)
        },
      },
      ...(reset === null ? [] : [reset]),
    ]
  }
}
