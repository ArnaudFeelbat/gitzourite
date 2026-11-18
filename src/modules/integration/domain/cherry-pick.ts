import type { CommitSha } from "@/modules/history"

export interface CherryPickRequest {
  /** In any order: git applies them in `chronologicalOrder`. */
  readonly commits: readonly CommitSha[]
  /** Append `(cherry picked from commit …)` to each message (`-x`). */
  readonly recordOrigin: boolean
}

/** What the order of a cherry-pick is read from. */
export interface CherryPickCandidate {
  readonly sha: CommitSha
  readonly parents: readonly CommitSha[]
  readonly committedAt: Date
}

/**
 * The order git applies `commits` in, as src-tauri/src/git/cherry_picking.rs
 * sends them: at each step, of the commits none of whose ancestors is left,
 * the one committed first, and of those the one given first. Ancestry is
 * read from the parents of the commits given, so an ancestor reached only
 * through a commit not given is ordered by its date, which in a history
 * goes with it.
 */
export function chronologicalOrder<Candidate extends CherryPickCandidate>(
  commits: readonly Candidate[]
): readonly Candidate[] {
  const given = new Set(commits.map(({ sha }) => sha))
  const parentsOf = new Map(
    commits.map(({ sha, parents }) => [
      sha,
      parents.filter((parent) => given.has(parent)),
    ])
  )
  const ancestorsOf = (sha: CommitSha): ReadonlySet<CommitSha> => {
    const ancestors = new Set<CommitSha>()
    const pending = [...(parentsOf.get(sha) ?? [])]
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (!ancestors.has(next)) {
        ancestors.add(next)
        pending.push(...(parentsOf.get(next) ?? []))
      }
    }
    return ancestors
  }
  const remaining = commits.map((commit) => ({
    commit,
    ancestors: ancestorsOf(commit.sha),
  }))
  const order: Candidate[] = []
  while (remaining.length > 0) {
    const left = new Set(remaining.map(({ commit }) => commit.sha))
    const ready = remaining.filter(
      ({ ancestors }) => ![...ancestors].some((sha) => left.has(sha))
    )
    // Ancestry has no cycle; should the parents ever read as one, the
    // order given breaks it rather than looping.
    const next = (ready.length > 0 ? ready : remaining).reduce(
      (first, other) =>
        other.commit.committedAt.getTime() < first.commit.committedAt.getTime()
          ? other
          : first
    )
    remaining.splice(remaining.indexOf(next), 1)
    order.push(next.commit)
  }
  return order
}
