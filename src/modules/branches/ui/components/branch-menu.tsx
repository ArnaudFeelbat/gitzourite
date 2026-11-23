import { GitBranchPlusIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { ContextMenuActions } from "@/shared/ui/components/context-menu-actions"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/ui/components/ui/context-menu"
import { useStartRemoveWorktree } from "@/modules/repositories"
import {
  useContributedBranchActions,
  type BranchMenuSubject,
} from "@/shared/ui/hooks/use-branch-menu-actions"

import { remoteBranchLabel, remoteCounterpart } from "../../domain/branch"
import type { BranchStart } from "../../domain/operations"
import { useBranchActions } from "../hooks/use-branch-actions"
import { useHeldWorktrees } from "../hooks/use-held-worktrees"
import {
  checkoutEntry,
  copyNameEntry,
  deleteBothEntry,
  deleteLocalEntry,
  deleteRemoteEntry,
  pushEntry,
  removeWorktreeEntries,
  renameEntry,
  setUpstreamEntry,
} from "./branch-menu-entries"
import type { BranchRow } from "./branch-tree-rows"
import { checkoutTargetOf } from "./checkout-target"

type BranchMenuProps = React.ComponentProps<typeof ContextMenuTrigger> & {
  readonly row: BranchRow
}

/** The row's full name: `main`, `origin/main`. */
function fullNameOf(row: BranchRow): string {
  return row.kind === "local" ? row.branch.name : remoteBranchLabel(row.branch)
}

function startOf(row: BranchRow): BranchStart {
  return row.kind === "local"
    ? { kind: "local", name: row.branch.name }
    : { kind: "remote", remote: row.branch.remote, name: row.branch.name }
}

/**
 * The row's branch as other modules see it. A gone upstream counts as none:
 * there is nothing left there to bring in.
 */
function subjectOf(row: BranchRow): BranchMenuSubject {
  if (row.kind === "remote") {
    return { kind: "remote", remote: row.branch.remote, name: row.branch.name }
  }
  const { name, isHead, upstream } = row.branch
  return {
    kind: "local",
    name,
    isHead,
    upstream:
      upstream === null || upstream.state.kind === "gone"
        ? null
        : { remote: upstream.remote, name: upstream.name },
  }
}

/**
 * A branch's row, and the menu a right click (or Shift+F10) opens on it:
 * what can be done with that branch, then what other modules add. A local
 * branch is renamed, given an upstream, and deleted, alone or with the
 * remote branch it tracks; one checked out in another, linked, work tree
 * offers to remove that work tree, alone or with the branch. A remote
 * branch is deleted on its remote.
 */
export function BranchMenu({ row, ...trigger }: BranchMenuProps) {
  const { t } = useTranslation("branches")
  const actions = useBranchActions()
  const heldWorktree = useHeldWorktrees()
  const startRemoveWorktree = useStartRemoveWorktree()
  const contributed = useContributedBranchActions()(subjectOf(row))
  const local = row.kind === "local" ? row.branch : null
  const current = local?.isHead === true
  const name = fullNameOf(row)
  const counterpart = local === null ? null : remoteCounterpart(local)
  const heldIn = local === null ? null : heldWorktree(local)

  return (
    <ContextMenu>
      <ContextMenuTrigger {...trigger} />
      <ContextMenuContent
        aria-label={t("menu.label", { name })}
        className="min-w-52"
      >
        <ContextMenuActions
          actions={[checkoutEntry(checkoutTargetOf(row), current, actions, t)]}
          separated={false}
        />
        <ContextMenuItem
          onClick={() => {
            actions.startCreate({ start: startOf(row), label: name })
          }}
        >
          <GitBranchPlusIcon />
          {t("menu.create")}
        </ContextMenuItem>
        {local !== null && (
          <>
            <ContextMenuActions
              actions={[pushEntry(local, actions, t)]}
              separated={false}
            />
            <ContextMenuActions
              actions={[
                renameEntry(local, actions, t),
                ...removeWorktreeEntries(
                  local,
                  heldIn,
                  startRemoveWorktree,
                  actions,
                  t
                ),
                setUpstreamEntry(local, actions, t),
              ]}
            />
            <ContextMenuActions
              actions={[
                deleteLocalEntry(local, heldIn, actions, t),
                ...(counterpart === null
                  ? []
                  : [deleteBothEntry(local, counterpart, heldIn, actions, t)]),
              ]}
            />
          </>
        )}
        {row.kind === "remote" && (
          <ContextMenuActions
            actions={[deleteRemoteEntry(row.branch, actions, t)]}
          />
        )}
        <ContextMenuActions actions={[copyNameEntry(name, actions, t)]} />
        <ContextMenuActions actions={contributed} />
      </ContextMenuContent>
    </ContextMenu>
  )
}
