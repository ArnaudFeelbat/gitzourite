import type { CommitSha, RowKind } from "./commit"

/**
 * How many colours the lanes cycle through. The UI maps each index to a CSS
 * token defined for the dark and the light theme alike.
 */
export const LANE_COLOUR_COUNT = 8

/** An index into the lane palette, below LANE_COLOUR_COUNT. */
export type LaneColour = number

/**
 * - `straight`: a lane going on down its column.
 * - `branch-out`: seen from the past, a branch leaving this commit: the lane
 *   of a child joins the commit's node from another column.
 * - `merge-in`: a merge's other parent, reached from the node in another
 *   column.
 */
export type SegmentKind = "straight" | "branch-out" | "merge-in"

/**
 * How a segment is drawn: `solid` for the history, `dashed` for the short
 * lane joining a stash to its base.
 */
export type SegmentLine = "solid" | "dashed"

/**
 * A line inside one row of the graph. Rows are drawn in two halves: a `top`
 * segment runs from column `from` at the row's top edge to column `to` at
 * its middle, where the node is; a `bottom` one from the middle to the
 * bottom edge. Each row draws only its own cell, so a virtualized list
 * renders any row alone.
 */
export interface GraphSegment {
  readonly from: number
  readonly to: number
  readonly colour: LaneColour
  readonly kind: SegmentKind
  readonly line: SegmentLine
}

/** What a row's node stands for: a commit, or a stash entry. */
export type GraphNode = RowKind

export interface GraphRow {
  /** The node's column. */
  readonly column: number
  readonly colour: LaneColour
  readonly node: GraphNode
  readonly top: readonly GraphSegment[]
  readonly bottom: readonly GraphSegment[]
}

export interface GraphLayout {
  readonly rows: readonly GraphRow[]
  /** The widest row, in columns: how wide the graph's column is. */
  readonly columns: number
}

/** What the layout needs of a commit. */
export interface GraphCommit {
  readonly sha: CommitSha
  /** A stash's only parent is its base. */
  readonly parents: readonly CommitSha[]
  readonly kind: GraphNode
}

/**
 * A column in use: the commit it runs down to, its colour, and whether it
 * is a stash's lane, which only ever ends at that stash's base.
 */
interface Lane {
  readonly awaits: CommitSha
  readonly colour: LaneColour
  readonly stash: boolean
}

/** The colour of a stash's lane, which the UI draws muted whatever it is. */
const STASH_COLOUR: LaneColour = 0

/**
 * Lays out the graph of `commits`, given in display order (children before
 * their parents, as `git log --date-order` gives them).
 *
 * Each column is a lane that waits for one commit. A commit takes the
 * leftmost lane waiting for it, or the leftmost free column when none does
 * (a branch tip); other lanes waiting for it end there. Its first parent
 * goes on down its lane; each other parent joins a lane already waiting for
 * it, or opens one in the leftmost free column. A root frees its lane.
 * Columns never move, so a lane is a straight line, and freed columns are
 * reused.
 *
 * A stash is a short side branch, dashed: its row opens a lane of its own
 * down to its base, right of the column the base is drawn in, that the
 * history's lanes never take as theirs. The base's column is known when a
 * lane already waits for it; otherwise the base will be a tip, and it is
 * the leftmost free column, which the stash leaves to it. So a stash never
 * moves the column of its base, and no merge joins a stash's lane.
 *
 * A row depends only on the rows above it: laying out more commits leaves
 * the first rows as they were, so a next page continues the graph. A
 * parent not loaded yet keeps its lane open to the bottom of the last row.
 *
 * Linear in rows times the width in use, which is the size of the drawing:
 * lookups are by map, only the segments are per column.
 */
export function layoutGraph(commits: readonly GraphCommit[]): GraphLayout {
  const lanes: (Lane | null)[] = []
  // The history's columns waiting for each commit, so a commit finds its
  // lanes at once; the stashes' lanes apart, which no commit continues.
  const waiting = new Map<CommitSha, number[]>()
  const stashesWaiting = new Map<CommitSha, number[]>()
  let coloursUsed = 0
  let columns = 0

  const nextColour = (): LaneColour => coloursUsed++ % LANE_COLOUR_COUNT
  const freeColumnFrom = (start: number): number => {
    for (let column = start; column < lanes.length; column += 1) {
      if (lanes[column] === null) {
        return column
      }
    }
    return Math.max(start, lanes.length)
  }
  const freeColumn = (): number => freeColumnFrom(0)
  const open = (
    column: number,
    awaits: CommitSha,
    colour: LaneColour,
    stash = false
  ) => {
    // A stash's column may stand past a free one left for its base.
    while (lanes.length < column) {
      lanes.push(null)
    }
    lanes[column] = { awaits, colour, stash }
    const byCommit = stash ? stashesWaiting : waiting
    const columnsWaiting = byCommit.get(awaits)
    if (columnsWaiting === undefined) {
      byCommit.set(awaits, [column])
    } else {
      columnsWaiting.push(column)
    }
  }
  const lineOf = (lane: Lane): SegmentLine => (lane.stash ? "dashed" : "solid")

  /** The lanes going on down through a row, as its bottom half draws them. */
  const goingOn = (skipped: ReadonlySet<number>): GraphSegment[] => {
    const bottom: GraphSegment[] = []
    lanes.forEach((lane, from) => {
      if (lane !== null && !skipped.has(from)) {
        bottom.push({
          from,
          to: from,
          colour: lane.colour,
          kind: "straight",
          line: lineOf(lane),
        })
      }
    })
    return bottom
  }

  const widen = (row: GraphRow): GraphRow => {
    const widest = Math.max(
      row.column,
      ...row.top.map((segment) => segment.from),
      ...row.bottom.map((segment) => segment.to)
    )
    columns = Math.max(columns, widest + 1)
    return row
  }

  const stashRow = (stash: GraphCommit): GraphRow => {
    const top = goingOn(new Set())
    const [base] = stash.parents
    const awaited = base === undefined ? undefined : waiting.get(base)
    const baseColumn =
      awaited === undefined || awaited.length === 0
        ? freeColumn()
        : Math.min(...awaited)
    const column = freeColumnFrom(baseColumn + 1)
    if (base !== undefined) {
      open(column, base, STASH_COLOUR, true)
    }
    return {
      column,
      colour: STASH_COLOUR,
      node: "stash",
      top,
      bottom: goingOn(new Set()),
    }
  }

  const commitRow = (commit: GraphCommit): GraphRow => {
    const arriving = waiting.get(commit.sha) ?? []
    const stashes = stashesWaiting.get(commit.sha) ?? []
    waiting.delete(commit.sha)
    stashesWaiting.delete(commit.sha)
    const column = arriving.length > 0 ? Math.min(...arriving) : freeColumn()
    const colour = lanes[column]?.colour ?? nextColour()

    const top: GraphSegment[] = []
    lanes.forEach((lane, from) => {
      if (lane === null) {
        return
      }
      const arrives = lane.awaits === commit.sha
      top.push({
        from,
        to: arrives ? column : from,
        colour: lane.colour,
        kind: arrives && from !== column ? "branch-out" : "straight",
        line: lineOf(lane),
      })
    })
    for (const ended of [...arriving, ...stashes]) {
      lanes[ended] = null
    }

    const parents = [...new Set(commit.parents)]
    const [firstParent, ...otherParents] = parents
    if (firstParent === undefined) {
      lanes[column] = null
    } else {
      open(column, firstParent, colour)
    }
    const merged: { readonly column: number; readonly colour: LaneColour }[] =
      []
    const opened = new Set<number>()
    for (const parent of otherParents) {
      const joined = waiting.get(parent)
      const existing =
        joined === undefined || joined.length === 0 ? null : Math.min(...joined)
      const existingLane = existing === null ? null : (lanes[existing] ?? null)
      if (existing !== null && existingLane !== null) {
        merged.push({ column: existing, colour: existingLane.colour })
      } else {
        const target = freeColumn()
        const targetColour = nextColour()
        open(target, parent, targetColour)
        opened.add(target)
        merged.push({ column: target, colour: targetColour })
      }
    }

    const bottom = goingOn(opened)
    for (const target of merged) {
      bottom.push({
        from: column,
        to: target.column,
        colour: target.colour,
        kind: "merge-in",
        line: "solid",
      })
    }
    return { column, colour, node: "commit", top, bottom }
  }

  const rows = commits.map((commit) =>
    widen(commit.kind === "stash" ? stashRow(commit) : commitRow(commit))
  )
  return { rows, columns }
}
