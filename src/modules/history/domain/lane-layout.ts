import type { CommitSha } from "./commit"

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
}

export interface GraphRow {
  /** The node's column. */
  readonly column: number
  readonly colour: LaneColour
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
  readonly parents: readonly CommitSha[]
}

/** A column in use: the commit it runs down to, and its colour. */
interface Lane {
  readonly awaits: CommitSha
  readonly colour: LaneColour
}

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
 * A row depends only on the rows above it: laying out more commits leaves
 * the first rows as they were, so a next page continues the graph. A
 * parent not loaded yet keeps its lane open to the bottom of the last row.
 *
 * Linear in rows times the width in use, which is the size of the drawing:
 * lookups are by map, only the segments are per column.
 */
export function layoutGraph(commits: readonly GraphCommit[]): GraphLayout {
  const lanes: (Lane | null)[] = []
  // The columns waiting for each commit, so a commit finds its lanes at once.
  const waiting = new Map<CommitSha, number[]>()
  let coloursUsed = 0
  let columns = 0

  const nextColour = (): LaneColour => coloursUsed++ % LANE_COLOUR_COUNT
  const freeColumn = (): number => {
    const free = lanes.indexOf(null)
    return free === -1 ? lanes.length : free
  }
  const open = (column: number, awaits: CommitSha, colour: LaneColour) => {
    lanes[column] = { awaits, colour }
    const columnsWaiting = waiting.get(awaits)
    if (columnsWaiting === undefined) {
      waiting.set(awaits, [column])
    } else {
      columnsWaiting.push(column)
    }
  }

  const rows = commits.map((commit): GraphRow => {
    const arriving = waiting.get(commit.sha) ?? []
    waiting.delete(commit.sha)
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
      })
    })
    for (const ended of arriving) {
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

    const bottom: GraphSegment[] = []
    lanes.forEach((lane, from) => {
      if (lane !== null && !opened.has(from)) {
        bottom.push({ from, to: from, colour: lane.colour, kind: "straight" })
      }
    })
    for (const target of merged) {
      bottom.push({
        from: column,
        to: target.column,
        colour: target.colour,
        kind: "merge-in",
      })
    }

    const widest = Math.max(
      column,
      ...top.map((segment) => segment.from),
      ...bottom.map((segment) => segment.to)
    )
    columns = Math.max(columns, widest + 1)
    return { column, colour, top, bottom }
  })

  return { rows, columns }
}
