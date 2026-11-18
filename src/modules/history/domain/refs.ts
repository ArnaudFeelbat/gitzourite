import { assertNever } from "@/shared/domain"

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

/** A label on a commit's row. */
export type RefLabel =
  | { readonly kind: "head-branch"; readonly name: string }
  | { readonly kind: "detached-head" }
  | { readonly kind: "local-branch"; readonly name: string }
  | { readonly kind: "remote-branch"; readonly name: string }
  | { readonly kind: "tag"; readonly name: string }

/** Which kinds of refs the history follows and labels. */
export interface RefVisibility {
  readonly remotes: boolean
  readonly tags: boolean
}

function isVisible(kind: RefKind, visibility: RefVisibility): boolean {
  switch (kind) {
    case "local-branch":
      return true
    case "remote-branch":
      return visibility.remotes
    case "tag":
      return visibility.tags
    default:
      return assertNever(kind)
  }
}

/**
 * The labels of every labelled commit, in GitKraken's order: HEAD and its
 * branch first, then local branches, remote branches and tags.
 */
export function labelsByCommit(
  { head, refs }: RepositoryRefs,
  visibility: RefVisibility
): ReadonlyMap<CommitSha, readonly RefLabel[]> {
  const labels = new Map<CommitSha, RefLabel[]>()
  const add = (sha: CommitSha, label: RefLabel) => {
    const existing = labels.get(sha)
    if (existing === undefined) {
      labels.set(sha, [label])
    } else {
      existing.push(label)
    }
  }
  if (head.kind === "detached") {
    add(head.sha, { kind: "detached-head" })
  }
  const headBranch = head.kind === "branch" ? head.name : null
  for (const ref of refs) {
    if (ref.kind === "local-branch" && ref.name === headBranch) {
      add(ref.target, { kind: "head-branch", name: ref.name })
    }
  }
  const order: readonly RefKind[] = ["local-branch", "remote-branch", "tag"]
  for (const kind of order) {
    if (!isVisible(kind, visibility)) {
      continue
    }
    for (const ref of refs) {
      if (
        ref.kind === kind &&
        !(kind === "local-branch" && ref.name === headBranch)
      ) {
        add(ref.target, { kind, name: ref.name })
      }
    }
  }
  return labels
}
