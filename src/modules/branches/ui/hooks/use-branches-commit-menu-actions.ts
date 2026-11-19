import { GitBranchPlusIcon, GitCommitVerticalIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseCommitSha, shortSha } from "@/modules/history"
import type {
  CommitMenuActions,
  CommitMenuSubject,
} from "@/shared/ui/hooks/use-commit-menu-actions"

import { useBranchActions } from "./use-branch-actions"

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
  return checkingOut ? t("commitMenu.checkingOut") : null
}

/**
 * What the branches add to the menu of one commit selected in the graph:
 * a branch starting there, and checking it out as a detached HEAD. Several
 * commits selected have no single place to start from: nothing then.
 */
export function useBranchesCommitMenuActions(): CommitMenuActions {
  const { t } = useTranslation("branches")
  const actions = useBranchActions()

  return (selection) => {
    const [commit] = selection.commits
    const sha = commit === undefined ? null : parseCommitSha(commit.sha)
    if (selection.commits.length !== 1 || sha === null) {
      return []
    }
    return [
      {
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
    ]
  }
}
