import {
  FolderGit2Icon,
  GitBranchIcon,
  GitBranchPlusIcon,
  GitCommitVerticalIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { parseBranchName } from "@/shared/domain"
import type { CommitMenuActions } from "@/shared/ui/hooks/use-commit-menu-actions"
import type { MenuAction } from "@/shared/ui/lib/menu-action"

import type { Repository } from "../../domain/repository"
import { worktreeHolding, type Worktree } from "../../domain/worktree"
import { useActiveRepository } from "./use-repository"
import {
  useStartCreateWorktree,
  type CreateWorktreeRequest,
} from "./use-start-create-worktree"
import { useWorktrees } from "./use-worktrees"

type Translate = ReturnType<typeof useTranslation<"repositories">>["t"]

/**
 * Why a local branch on the commit cannot get a work tree of its own: it
 * is checked out already, here or in another work tree, and git checks a
 * branch out in one work tree at most. Null when it can.
 */
function checkedOutReason(
  repository: Repository,
  branch: { readonly name: string; readonly isHead: boolean },
  worktrees: readonly Worktree[],
  t: Translate
): string | null {
  const holder = worktreeHolding(worktrees, branch.name)
  if (branch.isHead || holder?.path === repository.path) {
    return t("worktreeMenu.checkedOutHere")
  }
  return holder === null
    ? null
    : t("worktreeMenu.checkedOutIn", { path: holder.path })
}

/**
 * "Create worktree from" in the menu of one commit selected in the graph:
 * the commit itself as a detached HEAD, each local branch pointing at it,
 * and a new branch there. A branch checked out anywhere is listed,
 * disabled, saying where. Before the work trees are read, a branch is
 * offered; git has the last word. None while no repository is shown, and
 * none for several commits, which have no single place to start from.
 */
export function useWorktreeCommitMenuActions(): CommitMenuActions {
  const { t } = useTranslation("repositories")
  const repository = useActiveRepository()
  const worktrees = useWorktrees(repository?.path ?? null)
  const startCreate = useStartCreateWorktree()

  return ({ commits }) => {
    const [commit] = commits
    if (repository === null || commits.length !== 1 || commit === undefined) {
      return []
    }
    const known = { path: repository.path, name: repository.name }
    const open = (subject: CreateWorktreeRequest["subject"]) => () => {
      startCreate({ repository: known, subject })
    }
    const branches = commit.localBranches.flatMap((local): MenuAction[] => {
      const branch = parseBranchName(local.name)
      return branch === null
        ? []
        : [
            {
              kind: "action",
              id: `repositories:worktree-branch:${branch}`,
              label: branch,
              icon: GitBranchIcon,
              disabledReason: checkedOutReason(
                repository,
                local,
                worktrees.data ?? [],
                t
              ),
              run: open({ kind: "branch", branch }),
            },
          ]
    })
    return [
      {
        kind: "submenu",
        id: "repositories:worktree",
        label: t("worktreeMenu.create"),
        icon: FolderGit2Icon,
        disabledReason: null,
        entries: [
          {
            kind: "action",
            id: "repositories:worktree-detached",
            label: t("worktreeMenu.detached"),
            icon: GitCommitVerticalIcon,
            disabledReason: null,
            run: open({ kind: "detached", commit: commit.sha }),
          },
          ...branches,
          {
            kind: "action",
            id: "repositories:worktree-new-branch",
            label: t("worktreeMenu.newBranch"),
            icon: GitBranchPlusIcon,
            disabledReason: null,
            run: open({ kind: "new-branch", commit: commit.sha }),
          },
        ],
      },
    ]
  }
}
