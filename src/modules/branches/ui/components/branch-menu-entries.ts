import { CloudOffIcon, LinkIcon, PencilIcon, Trash2Icon } from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { MenuAction } from "@/shared/ui/lib/menu-action"

import { remoteBranchLabel, type RemoteBranchRef } from "../../domain/branch"
import { isProtectedBranch, type BranchName } from "../../domain/branch-name"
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
