import {
  remoteBranchesByRemote,
  remoteBranchLabel,
  type BranchList,
  type LocalBranch,
  type RemoteBranch,
} from "../../domain/branch"
import {
  branchTree,
  matchesFilter,
  type BranchTreeNode,
} from "../../domain/branch-tree"

/** What a row of the sidebar's tree opens and closes. */
export type ParentKind =
  "local-section" | "remote-section" | "remote" | "folder"

/** One row of the tree, flattened, as the keyboard walks it. */
export type TreeRow =
  | {
      readonly kind: "parent"
      readonly parent: ParentKind
      readonly id: string
      readonly level: number
      readonly label: string
      readonly expanded: boolean
    }
  | {
      readonly kind: "local"
      readonly id: string
      readonly level: number
      readonly label: string
      readonly branch: LocalBranch
    }
  | {
      readonly kind: "remote"
      readonly id: string
      readonly level: number
      readonly label: string
      readonly branch: RemoteBranch
    }

/** A row of a branch, local or remote. */
export type BranchRow = Exclude<TreeRow, { readonly kind: "parent" }>

export interface SectionLabels {
  readonly local: string
  readonly remote: string
}

interface Walk {
  readonly isOpen: (id: string) => boolean
  readonly rows: TreeRow[]
}

function walk<Leaf>(
  nodes: readonly BranchTreeNode<Leaf>[],
  scope: string,
  level: number,
  { isOpen, rows }: Walk,
  leafRow: (label: string, leaf: Leaf, level: number) => TreeRow
): void {
  for (const node of nodes) {
    if (node.kind === "branch") {
      rows.push(leafRow(node.label, node.leaf, level))
      continue
    }
    const id = `${scope}/folder:${node.path}`
    const expanded = isOpen(id)
    rows.push({
      kind: "parent",
      parent: "folder",
      id,
      level,
      label: node.label,
      expanded,
    })
    if (expanded) {
      walk(node.children, scope, level + 1, { isOpen, rows }, leafRow)
    }
  }
}

/**
 * The rows the tree shows: Local, then Remote by remote, branches in
 * folders by prefix, what is collapsed left out. A filter keeps only the
 * branches it matches, every folder open, and drops empty sections.
 */
export function treeRows(
  list: BranchList,
  filter: string,
  collapsed: ReadonlySet<string>,
  labels: SectionLabels
): readonly TreeRow[] {
  const filtering = filter.trim() !== ""
  const isOpen = (id: string) => filtering || !collapsed.has(id)
  const rows: TreeRow[] = []
  const local = list.local.filter(({ name }) => matchesFilter(name, filter))
  const remote = list.remote.filter((branch) =>
    matchesFilter(remoteBranchLabel(branch), filter)
  )

  if (local.length > 0 || !filtering) {
    const id = "local"
    rows.push({
      kind: "parent",
      parent: "local-section",
      id,
      level: 1,
      label: labels.local,
      expanded: isOpen(id),
    })
    if (isOpen(id)) {
      walk(
        branchTree(local, ({ name }) => name),
        "local",
        2,
        { isOpen, rows },
        (label, branch, level) => ({
          kind: "local",
          id: `local:${branch.name}`,
          level,
          label,
          branch,
        })
      )
    }
  }
  if (remote.length > 0 || (!filtering && list.remote.length > 0)) {
    const id = "remote"
    rows.push({
      kind: "parent",
      parent: "remote-section",
      id,
      level: 1,
      label: labels.remote,
      expanded: isOpen(id),
    })
    if (isOpen(id)) {
      for (const group of remoteBranchesByRemote(remote)) {
        const groupId = `remote:${group.remote}`
        rows.push({
          kind: "parent",
          parent: "remote",
          id: groupId,
          level: 2,
          label: group.remote,
          expanded: isOpen(groupId),
        })
        if (isOpen(groupId)) {
          walk(
            branchTree(group.branches, ({ name }) => name),
            groupId,
            3,
            { isOpen, rows },
            (label, branch, level) => ({
              kind: "remote",
              id: `remote-branch:${remoteBranchLabel(branch)}`,
              level,
              label,
              branch,
            })
          )
        }
      }
    }
  }
  return rows
}

/** The row a row sits under, for Left: the nearest one a level up. */
export function parentRowOf(
  rows: readonly TreeRow[],
  index: number
): TreeRow | null {
  const level = rows[index]?.level ?? 1
  for (let candidate = index - 1; candidate >= 0; candidate -= 1) {
    const row = rows[candidate]
    if (row !== undefined && row.level < level) {
      return row
    }
  }
  return null
}
