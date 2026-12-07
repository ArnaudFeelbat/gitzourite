import type { CommitSha } from "./commit"

/** The remote branch a local branch tracks: "origin" and "feat/x". */
export interface RefUpstream {
  /** "origin", or "." when the upstream is a local branch. */
  readonly remote: string
  readonly name: string
}

/** A branch or a tag, and the commit it names (an annotated tag peeled). */
export type GitRef =
  | {
      readonly kind: "local-branch"
      /** "main", "feat/x". */
      readonly name: string
      readonly target: CommitSha
      /** Null when it tracks nothing, or when what it tracked is gone. */
      readonly upstream: RefUpstream | null
    }
  | {
      readonly kind: "remote-branch"
      /** Short: "origin/feat/x". */
      readonly name: string
      readonly target: CommitSha
      /** "origin". */
      readonly remote: string
      /** The branch's name on the remote: "feat/x". */
      readonly branch: string
    }
  | {
      readonly kind: "tag"
      /** "v1.0". */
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
      /**
       * The root of the other work tree where the local branch is checked
       * out; absent when it is checked out nowhere else.
       */
      readonly worktree?: string
    }
  | { readonly kind: "detached-head" }
  | { readonly kind: "tag"; readonly name: string }

/** Which kinds of refs the history follows and labels. */
export interface RefVisibility {
  readonly remotes: boolean
  readonly tags: boolean
}

type BranchTip = Extract<RefTip, { kind: "branch" }>

/** The root of the work tree checking out each local branch, by its name. */
export type WorktreesByBranch = ReadonlyMap<string, string>

const NO_WORKTREES: WorktreesByBranch = new Map()

/**
 * The tips of every labelled commit, in GitKraken's order: a detached HEAD
 * or HEAD's branch first, then local branches, branches only on remotes,
 * and tags. A local branch and its remotes pointing at the same commit are
 * one tip, as they are one branch in sync. A local branch other than HEAD's
 * that `worktrees` holds is marked with that work tree.
 */
export function tipsByCommit(
  { head, refs }: RepositoryRefs,
  visibility: RefVisibility,
  worktrees: WorktreesByBranch = NO_WORKTREES
): ReadonlyMap<CommitSha, readonly RefTip[]> {
  const headBranch = head.kind === "branch" ? head.name : null
  const branches = new Map<string, BranchTip>()
  const keyOf = (sha: CommitSha, name: string) => `${sha} ${name}`
  for (const ref of refs) {
    if (ref.kind === "local-branch") {
      const isHead = ref.name === headBranch
      // HEAD's branch is held by the work tree shown: nowhere else.
      const worktree = isHead ? undefined : worktrees.get(ref.name)
      branches.set(keyOf(ref.target, ref.name), {
        kind: "branch",
        name: ref.name,
        isHead,
        local: true,
        remotes: [],
        ...(worktree === undefined ? {} : { worktree }),
      })
    }
  }
  const remoteOnly: { sha: CommitSha; tip: BranchTip }[] = []
  if (visibility.remotes) {
    for (const ref of refs) {
      if (ref.kind !== "remote-branch") {
        continue
      }
      const name = ref.branch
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

/** A local branch pointing at a commit. */
export interface LocalBranchAt {
  readonly name: string
  /** HEAD points at it: the branch checked out. */
  readonly isHead: boolean
  readonly upstream: RefUpstream | null
}

/** A remote branch pointing at a commit: "origin" and "feat/x". */
export interface RemoteBranchAt {
  readonly remote: string
  readonly name: string
}

/** The branches pointing at a commit, each in refname order. */
export interface BranchesAt {
  readonly local: readonly LocalBranchAt[]
  readonly remote: readonly RemoteBranchAt[]
}

/**
 * The branches pointing at each commit that has any: what a commit's menu
 * may act on. Remote branches only when the history follows them, as the
 * graph labels them only then.
 */
export function branchesByCommit(
  { head, refs }: RepositoryRefs,
  visibility: Pick<RefVisibility, "remotes">
): ReadonlyMap<CommitSha, BranchesAt> {
  const headBranch = head.kind === "branch" ? head.name : null
  const local = new Map<CommitSha, LocalBranchAt[]>()
  const remote = new Map<CommitSha, RemoteBranchAt[]>()
  const push = <Branch>(
    into: Map<CommitSha, Branch[]>,
    sha: CommitSha,
    branch: Branch
  ) => {
    into.set(sha, [...(into.get(sha) ?? []), branch])
  }
  for (const ref of refs) {
    if (ref.kind === "local-branch") {
      push(local, ref.target, {
        name: ref.name,
        isHead: ref.name === headBranch,
        upstream: ref.upstream,
      })
    } else if (ref.kind === "remote-branch" && visibility.remotes) {
      push(remote, ref.target, { remote: ref.remote, name: ref.branch })
    }
  }
  const branches = new Map<CommitSha, BranchesAt>()
  for (const sha of new Set([...local.keys(), ...remote.keys()])) {
    branches.set(sha, {
      local: local.get(sha) ?? [],
      remote: remote.get(sha) ?? [],
    })
  }
  return branches
}

/**
 * The tags pointing at each commit that has any, in refname order: what a
 * commit's menu may act on. Only when the history follows tags, as the
 * graph labels them only then.
 */
export function tagsByCommit(
  { refs }: RepositoryRefs,
  visibility: Pick<RefVisibility, "tags">
): ReadonlyMap<CommitSha, readonly string[]> {
  const tags = new Map<CommitSha, string[]>()
  if (!visibility.tags) {
    return tags
  }
  for (const ref of refs) {
    if (ref.kind === "tag") {
      tags.set(ref.target, [...(tags.get(ref.target) ?? []), ref.name])
    }
  }
  return tags
}

/**
 * What double-clicking a label checks out: a local branch, or a remote one
 * through the local branch tracking it.
 */
export type TipCheckout =
  | { readonly kind: "local"; readonly name: string }
  | { readonly kind: "remote"; readonly remote: string; readonly name: string }

/** The remote preferred when HEAD's branch tracks none. */
const DEFAULT_REMOTE = "origin"

/** What git calls the repository itself when it stands for a remote. */
const LOCAL_REMOTE = "."

/** The remote HEAD's branch tracks; null when it tracks none. */
function headRemote(
  branches: ReadonlyMap<CommitSha, BranchesAt>,
  head: HistoryHead | null
): string | null {
  if (head?.kind !== "branch") {
    return null
  }
  const remote = branches.get(head.sha)?.local.find(({ isHead }) => isHead)
    ?.upstream?.remote
  return remote === undefined || remote === LOCAL_REMOTE ? null : remote
}

/**
 * What double-clicking `tip`, on the commit `sha`, checks out: its local
 * branch when that points here, else its remote branch, from the remote
 * HEAD's branch tracks, else from origin, else the first. Null for the
 * branch checked out, a detached HEAD and a tag.
 */
export function tipCheckout(
  tip: RefTip,
  sha: CommitSha,
  branches: ReadonlyMap<CommitSha, BranchesAt>,
  head: HistoryHead | null
): TipCheckout | null {
  if (tip.kind !== "branch" || tip.isHead) {
    return null
  }
  if (tip.local) {
    return { kind: "local", name: tip.name }
  }
  const candidates = (branches.get(sha)?.remote ?? []).filter(
    ({ name }) => name === tip.name
  )
  const preferred = [headRemote(branches, head), DEFAULT_REMOTE].flatMap(
    (remote) => candidates.filter((candidate) => candidate.remote === remote)
  )
  const chosen = preferred[0] ?? candidates[0]
  return chosen === undefined
    ? null
    : { kind: "remote", remote: chosen.remote, name: chosen.name }
}
