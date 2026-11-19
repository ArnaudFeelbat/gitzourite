import {
  ArrowUpFromLineIcon,
  CloudOffIcon,
  GitBranchIcon,
  LinkIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { MenuAction } from "@/shared/ui/lib/menu-action"

import { remoteBranchLabel, type RemoteBranchRef } from "../../domain/branch"
import { isProtectedBranch, type BranchName } from "../../domain/branch-name"
import type { CheckoutTarget } from "../../domain/operations"
import type { BranchActions } from "../hooks/use-branch-actions"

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

/** "Delete…" the local branch; never the one checked out. */
export function deleteLocalEntry(
  { name, isHead }: LocalBranchSubject,
  actions: BranchActions,
  t: Translate
): MenuAction {
  return {
    kind: "action",
    id: `branches:delete:${name}`,
    label: t("menu.delete"),
    icon: Trash2Icon,
    disabledReason: isHead ? t("menu.deleteCurrent") : null,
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
 * tracks; neither when the local one is checked out or the remote one is
 * main or master.
 */
export function deleteBothEntry(
  local: LocalBranchSubject,
  remote: RemoteBranchRef,
  actions: BranchActions,
  t: Translate
): MenuAction {
  const label = remoteBranchLabel(remote)
  return {
    kind: "action",
    id: `branches:delete-both:${local.name}`,
    label: t("menu.deleteBoth", { branch: local.name, remote: label }),
    icon: Trash2Icon,
    disabledReason: local.isHead
      ? t("menu.deleteCurrent")
      : remoteDeletionBlocked(remote, t),
    run: () => {
      actions.startDelete({ branch: local.name, remote })
    },
  }
}
