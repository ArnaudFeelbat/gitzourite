import {
  ArrowUpFromLineIcon,
  CloudOffIcon,
  CopyIcon,
  FolderMinusIcon,
  FolderXIcon,
  GitBranchIcon,
  LinkIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { RemoveWorktreeRequest } from "@/modules/repositories"
import type { MenuAction } from "@/shared/ui/lib/menu-action"

import { remoteBranchLabel, type RemoteBranchRef } from "../../domain/branch"
import { isProtectedBranch, type BranchName } from "../../domain/branch-name"
import type { CheckoutTarget } from "../../domain/operations"
import type { BranchActions } from "../hooks/use-branch-actions"
import type { HeldWorktree } from "../hooks/use-held-worktrees"

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

// The entries a local or a remote branch's menu offers, by name, for the
// sidebar's menu and the graph's labels alike. Each id is prefixed with
// what it acts on, so several branches' entries can share one menu.

/** A local branch, as these entries need it. */
interface LocalBranchSubject {
  readonly name: BranchName
  /** It is the branch checked out. */
  readonly isHead: boolean
}

/** The full name of what a checkout switches to: `main`, `origin/main`. */
function checkoutTargetLabel(target: CheckoutTarget): string {
  return target.kind === "local" ? target.name : remoteBranchLabel(target)
}

/**
 * "Checkout": a local branch, or a remote one through the local branch
 * tracking it, made when there is none. Never the branch checked out.
 */
export function checkoutEntry(
  target: CheckoutTarget,
  isHead: boolean,
  actions: BranchActions,
  t: Translate
): MenuAction {
  return {
    kind: "action",
    id: `branches:checkout:${checkoutTargetLabel(target)}`,
    label: t("menu.checkout"),
    icon: GitBranchIcon,
    disabledReason: isHead
      ? t("menu.checkoutCurrent")
      : actions.checkingOut
        ? t("menu.checkingOut")
        : null,
    run: () => {
      actions.checkout(target)
    },
  }
}

/** "Copy branch name": its full name, `main` or `origin/main`. */
export function copyNameEntry(
  name: string,
  actions: BranchActions,
  t: Translate
): MenuAction {
  return {
    kind: "action",
    id: `branches:copy-name:${name}`,
    label: t("menu.copyName"),
    icon: CopyIcon,
    disabledReason: null,
    run: () => {
      actions.copyName(name)
    },
  }
}

/** "Push" a local branch, with --set-upstream when it tracks nothing. */
export function pushEntry(
  { name }: LocalBranchSubject,
  actions: BranchActions,
  t: Translate
): MenuAction {
  return {
    kind: "action",
    id: `branches:push:${name}`,
    label: t("menu.push"),
    icon: ArrowUpFromLineIcon,
    disabledReason: actions.pushing ? t("menu.pushing") : null,
    run: () => {
      actions.push(name)
    },
  }
}

/** "Rename…", for any local branch: the one checked out included. */
export function renameEntry(
  { name }: LocalBranchSubject,
  actions: BranchActions,
  t: Translate
): MenuAction {
  return {
    kind: "action",
    id: `branches:rename:${name}`,
    label: t("menu.rename"),
    icon: PencilIcon,
    disabledReason: null,
    run: () => {
      actions.startRename(name)
    },
  }
}

/** "Set upstream…": track a remote branch, or none. */
export function setUpstreamEntry(
  { name }: LocalBranchSubject,
  actions: BranchActions,
  t: Translate
): MenuAction {
  return {
    kind: "action",
    id: `branches:set-upstream:${name}`,
    label: t("menu.setUpstream"),
    icon: LinkIcon,
    disabledReason: null,
    run: () => {
      actions.startSetUpstream(name)
    },
  }
}

/**
 * Why a local branch may not be deleted: it is checked out, here or in
 * another work tree, which git refuses. Null when it may.
 */
function localDeletionBlocked(
  { isHead }: LocalBranchSubject,
  heldIn: HeldWorktree | null,
  t: Translate
): string | null {
  if (isHead) {
    return t("menu.deleteCurrent")
  }
  return heldIn === null ? null : t("menu.checkedOutIn", { path: heldIn.path })
}

/**
 * "Remove this worktree…" and "Remove worktree and delete branch…", for a
 * branch checked out in another, linked, work tree: none otherwise. The
 * second deletes the branch once the work tree is gone, without asking
 * again what its confirmation already named.
 */
export function removeWorktreeEntries(
  { name }: LocalBranchSubject,
  heldIn: HeldWorktree | null,
  startRemove: (request: RemoveWorktreeRequest) => void,
  actions: BranchActions,
  t: Translate
): readonly MenuAction[] {
  if (heldIn === null || !heldIn.removable) {
    return []
  }
  const removal = {
    repository: heldIn.repository,
    worktree: heldIn.path,
    branch: name,
    force: false,
  }
  return [
    {
      kind: "action",
      id: `branches:remove-worktree:${name}`,
      label: t("menu.removeWorktree"),
      icon: FolderMinusIcon,
      disabledReason: null,
      run: () => {
        startRemove({ ...removal, afterRemoval: null })
      },
    },
    {
      kind: "action",
      id: `branches:remove-worktree-and-branch:${name}`,
      label: t("menu.removeWorktreeAndBranch"),
      icon: FolderXIcon,
      disabledReason: null,
      run: () => {
        startRemove({
          ...removal,
          afterRemoval: () => {
            actions.deleteConfirmed({ branch: name, remote: null })
          },
        })
      },
    },
  ]
}

/**
 * "Delete…" the local branch; never one checked out, here or in another
 * work tree.
 */
export function deleteLocalEntry(
  local: LocalBranchSubject,
  heldIn: HeldWorktree | null,
  actions: BranchActions,
  t: Translate
): MenuAction {
  const { name } = local
  return {
    kind: "action",
    id: `branches:delete:${name}`,
    label: t("menu.delete"),
    icon: Trash2Icon,
    disabledReason: localDeletionBlocked(local, heldIn, t),
    run: () => {
      actions.startDelete({ branch: name, remote: null })
    },
  }
}

/** Why a remote branch may not be deleted here; null when it may. */
function remoteDeletionBlocked(
  remote: RemoteBranchRef,
  t: Translate
): string | null {
  return isProtectedBranch(remote.name)
    ? t("menu.deleteRemoteProtected", { remote: remoteBranchLabel(remote) })
    : null
}

/** "Delete origin/x…": the branch on its remote; never main nor master. */
export function deleteRemoteEntry(
  remote: RemoteBranchRef,
  actions: BranchActions,
  t: Translate
): MenuAction {
  const label = remoteBranchLabel(remote)
  return {
    kind: "action",
    id: `branches:delete-remote:${label}`,
    label: t("menu.deleteRemote", { remote: label }),
    icon: CloudOffIcon,
    disabledReason: remoteDeletionBlocked(remote, t),
    run: () => {
      actions.startDeleteRemote(remote)
    },
  }
}

/**
 * "Delete x and origin/x…": the local branch, then the remote branch it
 * tracks; neither when the local one is checked out, here or in another
 * work tree, or the remote one is main or master.
 */
export function deleteBothEntry(
  local: LocalBranchSubject,
  remote: RemoteBranchRef,
  heldIn: HeldWorktree | null,
  actions: BranchActions,
  t: Translate
): MenuAction {
  const label = remoteBranchLabel(remote)
  return {
    kind: "action",
    id: `branches:delete-both:${local.name}`,
    label: t("menu.deleteBoth", { branch: local.name, remote: label }),
    icon: Trash2Icon,
    disabledReason:
      localDeletionBlocked(local, heldIn, t) ??
      remoteDeletionBlocked(remote, t),
    run: () => {
      actions.startDelete({ branch: local.name, remote })
    },
  }
}
