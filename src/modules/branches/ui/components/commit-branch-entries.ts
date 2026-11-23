import { CloudIcon, GitBranchIcon } from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { RemoveWorktreeRequest } from "@/modules/repositories"
import type {
  BranchMenuActions,
  BranchMenuSubject,
} from "@/shared/ui/hooks/use-branch-menu-actions"
import type { CommitMenuSubject } from "@/shared/ui/hooks/use-commit-menu-actions"
import type { MenuEntry, MenuGroup } from "@/shared/ui/lib/menu-action"

import { remoteBranchLabel, type RemoteBranchRef } from "../../domain/branch"
import { parseBranchName } from "../../domain/branch-name"
import {
  commitBranchLabels,
  trackedRemoteBranch,
  type CommitBranchLabel,
  type LocalBranchOnCommit,
} from "../../domain/commit-branches"
import type { BranchActions } from "../hooks/use-branch-actions"
import type { HeldWorktree } from "../hooks/use-held-worktrees"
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

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

type CommitMenuCommit = CommitMenuSubject["commits"][number]

/**
 * What the commit's branch entries need beyond the branch operations:
 * where else a local branch is checked out, and the removal of that work
 * tree.
 */
interface CommitBranchWorktrees {
  readonly heldIn: (branch: LocalBranchOnCommit) => HeldWorktree | null
  readonly startRemove: (request: RemoveWorktreeRequest) => void
}

/** A remote branch named in plain strings; null for a name git refuses. */
function remoteBranchOf({
  remote,
  name,
}: {
  readonly remote: string
  readonly name: string
}): RemoteBranchRef | null {
  const parsed = parseBranchName(name)
  return parsed === null ? null : { remote, name: parsed }
}

/** The commit's local branches whose names git accepts. */
function localBranchesOf(
  commit: CommitMenuCommit
): readonly LocalBranchOnCommit[] {
  return commit.localBranches.flatMap(({ name, isHead, upstream }) => {
    const parsed = parseBranchName(name)
    if (parsed === null) {
      return []
    }
    const tracked = upstream === null ? null : remoteBranchOf(upstream)
    return [{ name: parsed, isHead, tracked: trackedRemoteBranch(tracked) }]
  })
}

/** The label as other modules' branch menus see it. */
function subjectOf(
  label: CommitBranchLabel,
  commit: CommitMenuCommit
): BranchMenuSubject {
  if (label.kind === "remote") {
    return { kind: "remote", ...label.branch }
  }
  const { name, isHead } = label.branch
  const upstream =
    commit.localBranches.find((local) => local.name === name)?.upstream ?? null
  return { kind: "local", name, isHead, upstream }
}

/** What this module itself offers for one label. */
function ownEntries(
  label: CommitBranchLabel,
  actions: BranchActions,
  worktrees: CommitBranchWorktrees,
  t: Translate
): readonly MenuEntry[] {
  if (label.kind === "remote") {
    const remote = label.branch
    return [
      checkoutEntry({ kind: "remote", ...remote }, false, actions, t),
      deleteRemoteEntry(remote, actions, t),
      copyNameEntry(remoteBranchLabel(remote), actions, t),
    ]
  }
  const local = label.branch
  const { tracked } = local
  const heldIn = worktrees.heldIn(local)
  return [
    pushEntry(local, actions, t),
    setUpstreamEntry(local, actions, t),
    checkoutEntry(
      { kind: "local", name: local.name },
      local.isHead,
      actions,
      t
    ),
    renameEntry(local, actions, t),
    ...removeWorktreeEntries(local, heldIn, worktrees.startRemove, actions, t),
    deleteLocalEntry(local, heldIn, actions, t),
    ...(tracked === null
      ? []
      : [
          deleteRemoteEntry(tracked, actions, t),
          deleteBothEntry(local, tracked, heldIn, actions, t),
        ]),
    copyNameEntry(local.name, actions, t),
  ]
}

/** The label's full name: `feat/x`, `origin/feat/x`. */
function nameOf(label: CommitBranchLabel): string {
  return label.kind === "local"
    ? label.branch.name
    : remoteBranchLabel(label.branch)
}

/**
 * What the commit's menu offers for the branches pointing at it: each
 * branch's own menu, as the sidebar's (other modules' entries, such as
 * pulling it, first; then this module's). One branch's entries are listed
 * in the menu itself, under its name; several branches each get a submenu
 * named after them, so the menu stays short. Null when no branch points
 * at the commit.
 */
export function commitBranchEntries(
  commit: CommitMenuCommit,
  contributed: BranchMenuActions,
  actions: BranchActions,
  worktrees: CommitBranchWorktrees,
  t: Translate
): MenuGroup | null {
  const remotes = commit.remoteBranches.flatMap((remote) => {
    const parsed = remoteBranchOf(remote)
    return parsed === null ? [] : [parsed]
  })
  const labels = commitBranchLabels(localBranchesOf(commit), remotes)
  const entriesOf = (label: CommitBranchLabel): readonly MenuEntry[] => [
    ...contributed(subjectOf(label, commit)),
    ...ownEntries(label, actions, worktrees, t),
  ]
  const [only] = labels
  if (only === undefined) {
    return null
  }
  if (labels.length === 1) {
    return {
      kind: "group",
      id: "branches:commit-branch",
      label: nameOf(only),
      entries: entriesOf(only),
    }
  }
  return {
    kind: "group",
    id: "branches:commit-branches",
    label: null,
    entries: labels.map((label) => ({
      kind: "submenu",
      id: `branches:commit-branch:${label.kind}:${nameOf(label)}`,
      label: nameOf(label),
      icon: label.kind === "local" ? GitBranchIcon : CloudIcon,
      disabledReason: null,
      entries: entriesOf(label),
    })),
  }
}
