import type { CommitSha } from "./commit"
import type { GraphCommit } from "./lane-layout"
import type { RefTip } from "./refs"

/** A tip that may own a lane: a branch or a detached HEAD, never a tag. */
export type LaneTip = Exclude<RefTip, { kind: "tag" }>

function ownsLanes(tip: RefTip): tip is LaneTip {
  return tip.kind !== "tag"
}

/** The tip whose lane a commit is drawn in, and the commit it points at. */
export interface LaneBranch {
  readonly tip: LaneTip
  /** The tip's own commit: where checking it out reads its branches. */
  readonly at: CommitSha
}

/**
 * The tip owning a lane among a commit's tips: the first one the ref column
 * shows that is not a tag, as a tag marks a commit and draws no lane. The
 * column's order (a detached HEAD or HEAD's branch, then local branches,
 * then branches only on remotes) is thus the priority: the label read
 * first owns the lane, and a local branch wins over one only on remotes.
 */
function laneOwner(tips: readonly RefTip[]): LaneTip | undefined {
  return tips.find(ownsLanes)
}

/**
 * The branch each loaded commit belongs to, as GitKraken names it on
 * hover: the tip reaching it by first parents, which is the lane the
 * commit is drawn in.
 *
 * `commits` come in display order, children before their parents. Walking
 * them newest first, each tip claims its commit and its first-parent chain
 * down to a commit already claimed, or to one not loaded. A merged branch's
 * commits, reached from the merge only as a second parent, are thus left
 * to that branch's own tip when it is still there. A commit no tip reaches
 * (a deleted branch's, or one whose tip is not loaded) has no entry.
 *
 * Linear in the commits: each is claimed at most once.
 */
export function laneBranchByCommit(
  commits: readonly GraphCommit[],
  tips: ReadonlyMap<CommitSha, readonly RefTip[]>
): ReadonlyMap<CommitSha, LaneBranch> {
  const firstParents = new Map<CommitSha, CommitSha | undefined>(
    commits.map(({ sha, parents }) => [sha, parents[0]])
  )
  const owners = new Map<CommitSha, LaneBranch>()
  for (const { sha } of commits) {
    const owner = laneOwner(tips.get(sha) ?? [])
    if (owner === undefined || owners.has(sha)) {
      continue
    }
    const claim: LaneBranch = { tip: owner, at: sha }
    let next: CommitSha | undefined = sha
    while (next !== undefined && firstParents.has(next) && !owners.has(next)) {
      owners.set(next, claim)
      next = firstParents.get(next)
    }
  }
  return owners
}
