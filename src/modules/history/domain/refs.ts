import type { CommitSha } from "./commit"

export type RefKind = "local-branch" | "remote-branch" | "tag"

/** A branch or a tag, and the commit it names (an annotated tag peeled). */
export interface GitRef {
  readonly kind: RefKind
  /** Short: "main", "origin/main", "v1.0". */
  readonly name: string
  readonly target: CommitSha
}

/** What HEAD points at, as the history marks it. */
export type HistoryHead =
  | {
      readonly kind: "branch"
      readonly name: string
      readonly sha: CommitSha
    }
  | { readonly kind: "detached"; readonly sha: CommitSha }
  /** A branch with no commit yet: nothing to mark. */
  | { readonly kind: "unborn"; readonly branch: string }

export interface RepositoryRefs {
  readonly head: HistoryHead
  readonly refs: readonly GitRef[]
}

/**
 * What the ref column shows on a commit: a branch, with where it lives
 * (here, on remotes, or both, when they agree), a detached HEAD, or a tag.
 */
export type RefTip =
  | {
      readonly kind: "branch"
      /** Without the remote: "main", for "main" and "origin/main" alike. */
      readonly name: string
      readonly isHead: boolean
      /** Whether the local branch points here. */
      readonly local: boolean
      /** The remote branches of that name pointing here: "origin/main". */
      readonly remotes: readonly string[]
    }
  | { readonly kind: "detached-head" }
  | { readonly kind: "tag"; readonly name: string }

/** Which kinds of refs the history follows and labels. */
export interface RefVisibility {
  readonly remotes: boolean
  readonly tags: boolean
}

type BranchTip = Extract<RefTip, { kind: "branch" }>

/** "origin/feat/x" is the branch "feat/x" of the remote "origin". */
function branchOfRemote(remoteRef: string): string {
  const slash = remoteRef.indexOf("/")
  return slash === -1 ? remoteRef : remoteRef.slice(slash + 1)
}

/**
 * The tips of every labelled commit, in GitKraken's order: a detached HEAD
 * or HEAD's branch first, then local branches, branches only on remotes,
 * and tags. A local branch and its remotes pointing at the same commit are
 * one tip, as they are one branch in sync.
 */
export function tipsByCommit(
  { head, refs }: RepositoryRefs,
  visibility: RefVisibility
): ReadonlyMap<CommitSha, readonly RefTip[]> {
  const headBranch = head.kind === "branch" ? head.name : null
  const branches = new Map<string, BranchTip>()
  const keyOf = (sha: CommitSha, name: string) => `${sha} ${name}`
  for (const ref of refs) {
    if (ref.kind === "local-branch") {
      branches.set(keyOf(ref.target, ref.name), {
        kind: "branch",
        name: ref.name,
        isHead: ref.name === headBranch,
        local: true,
        remotes: [],
      })
    }
  }
  const remoteOnly: { sha: CommitSha; tip: BranchTip }[] = []
  if (visibility.remotes) {
    for (const ref of refs) {
      if (ref.kind !== "remote-branch") {
        continue
      }
      const name = branchOfRemote(ref.name)
      const key = keyOf(ref.target, name)
      const existing = branches.get(key)
      if (existing === undefined) {
        const tip: BranchTip = {
          kind: "branch",
          name,
          isHead: false,
          local: false,
          remotes: [ref.name],
        }
        branches.set(key, tip)
        remoteOnly.push({ sha: ref.target, tip })
      } else {
        branches.set(key, {
          ...existing,
          remotes: [...existing.remotes, ref.name],
        })
      }
    }
  }

  const tips = new Map<CommitSha, RefTip[]>()
  const add = (sha: CommitSha, tip: RefTip) => {
    const existing = tips.get(sha)
    if (existing === undefined) {
      tips.set(sha, [tip])
    } else {
      existing.push(tip)
    }
  }
  if (head.kind === "detached") {
    add(head.sha, { kind: "detached-head" })
  }
  const locals = refs.filter((ref) => ref.kind === "local-branch")
  const headFirst = [
    ...locals.filter((ref) => ref.name === headBranch),
    ...locals.filter((ref) => ref.name !== headBranch),
  ]
  for (const ref of headFirst) {
    const tip = branches.get(keyOf(ref.target, ref.name))
    if (tip !== undefined) {
      add(ref.target, tip)
    }
  }
  for (const { sha, tip } of remoteOnly) {
    // The latest version, with every remote of that name added.
    const joined = branches.get(keyOf(sha, tip.name))
    if (joined !== undefined) {
      add(sha, joined)
    }
  }
  if (visibility.tags) {
    for (const ref of refs) {
      if (ref.kind === "tag") {
        add(ref.target, { kind: "tag", name: ref.name })
      }
    }
  }
  return tips
}
