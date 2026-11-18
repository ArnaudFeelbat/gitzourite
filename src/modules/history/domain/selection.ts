import type { CommitSha } from "./commit"

/**
 * Several commits selected in the graph: the primary one, which the
 * address keeps and the detail panel shows, and the others picked beside
 * it with Cmd-click or Shift-click.
 */
export interface CommitSelection {
  readonly primary: CommitSha
  /** Never holds the primary. */
  readonly extras: ReadonlySet<CommitSha>
}

const NONE: ReadonlySet<CommitSha> = new Set()

/** One commit selected, alone. */
export function singleSelection(primary: CommitSha): CommitSelection {
  return { primary, extras: NONE }
}

/**
 * Cmd-click on `sha`: added if it was not selected, removed if it was.
 * Removing the primary moves it to the nearest commit still selected in
 * `order` (the newer one on a tie), so the detail panel keeps showing one
 * of the selection; the last commit selected stays selected.
 */
export function toggleCommit(
  selection: CommitSelection,
  sha: CommitSha,
  order: readonly CommitSha[]
): CommitSelection {
  const { primary, extras } = selection
  if (sha !== primary) {
    const toggled = new Set(extras)
    if (!toggled.delete(sha)) {
      toggled.add(sha)
    }
    return { primary, extras: toggled }
  }
  const from = order.indexOf(primary)
  const [nearest] = [...extras]
    .map((candidate) => ({ sha: candidate, index: order.indexOf(candidate) }))
    .sort(
      (one, other) =>
        Math.abs(one.index - from) - Math.abs(other.index - from) ||
        one.index - other.index
    )
  if (nearest === undefined) {
    return selection
  }
  const rest = new Set(extras)
  rest.delete(nearest.sha)
  return { primary: nearest.sha, extras: rest }
}

/**
 * Shift-click on `to`: every commit of `order` from the primary to `to`,
 * both included; the primary stays. A commit `order` lacks selects
 * nothing more.
 */
export function rangeSelection(
  primary: CommitSha,
  to: CommitSha,
  order: readonly CommitSha[]
): CommitSelection {
  const from = order.indexOf(primary)
  const end = order.indexOf(to)
  if (from === -1 || end === -1) {
    return singleSelection(primary)
  }
  const range = order.slice(Math.min(from, end), Math.max(from, end) + 1)
  return {
    primary,
    extras: new Set(range.filter((sha) => sha !== primary)),
  }
}

/** Whether `sha` is one of the commits selected. */
export function isSelected(
  selection: CommitSelection,
  sha: CommitSha
): boolean {
  return sha === selection.primary || selection.extras.has(sha)
}
