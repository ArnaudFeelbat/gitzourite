/**
 * Branches grouped by their folder prefix, as GitKraken shows them: `feat/`
 * and `fix/` become folders. Generic over what a leaf carries, so local and
 * remote branches share it.
 */
export type BranchTreeNode<Leaf> =
  | {
      readonly kind: "folder"
      /** The folder's own segment: `feat`. */
      readonly label: string
      /** Every segment up to it, unique among folders: `feat/ui`. */
      readonly path: string
      readonly children: readonly BranchTreeNode<Leaf>[]
    }
  | {
      readonly kind: "branch"
      /** The name's last segment: `export-pdf`. */
      readonly label: string
      readonly leaf: Leaf
    }

interface MutableFolder<Leaf> {
  readonly folders: Map<string, MutableFolder<Leaf>>
  readonly leaves: { readonly label: string; readonly leaf: Leaf }[]
}

function emptyFolder<Leaf>(): MutableFolder<Leaf> {
  return { folders: new Map(), leaves: [] }
}

function nodesOf<Leaf>(
  folder: MutableFolder<Leaf>,
  prefix: string
): readonly BranchTreeNode<Leaf>[] {
  const folders = [...folder.folders].map(
    ([label, inner]): BranchTreeNode<Leaf> => {
      const path = prefix === "" ? label : `${prefix}/${label}`
      return { kind: "folder", label, path, children: nodesOf(inner, path) }
    }
  )
  const leaves = folder.leaves.map(({ label, leaf }): BranchTreeNode<Leaf> => ({
    kind: "branch",
    label,
    leaf,
  }))
  // Folders first, as a file browser lists them; each in the given order.
  return [...folders, ...leaves]
}

/** The leaves in folders named by their `/` segments, in the given order. */
export function branchTree<Leaf>(
  leaves: readonly Leaf[],
  nameOf: (leaf: Leaf) => string
): readonly BranchTreeNode<Leaf>[] {
  const root = emptyFolder<Leaf>()
  for (const leaf of leaves) {
    const segments = nameOf(leaf).split("/")
    const label = segments.pop() ?? ""
    let folder = root
    for (const segment of segments) {
      const inner = folder.folders.get(segment) ?? emptyFolder<Leaf>()
      folder.folders.set(segment, inner)
      folder = inner
    }
    folder.leaves.push({ label, leaf })
  }
  return nodesOf(root, "")
}

/** Whether `name` matches what the filter holds, ignoring case. */
export function matchesFilter(name: string, filter: string): boolean {
  return name.toLowerCase().includes(filter.trim().toLowerCase())
}
