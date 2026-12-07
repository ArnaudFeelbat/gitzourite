import { LANE_WIDTH } from "../../domain/graph-width"
import type { GraphRow, GraphSegment } from "../../domain/lane-layout"
import { ROW_HEIGHT, SHOWN_WITH_ROW, laneColour } from "./graph-geometry"

const NODE_RADIUS = 4.5
const MERGE_RADIUS = 3.5
/** Half a stash's square side: as wide as a commit's dot. */
const STASH_HALF_SIDE = 4.5
const LINE_WIDTH = 2
const MIDDLE = ROW_HEIGHT / 2
/** The lane branch's line, dashed as its label's border. */
const LANE_LINE_DASHES = "3 2"
/** A stash's lane and node: dashed, in the muted colour, apart from history. */
const STASH_DASHES = "2 2"
const STASH_COLOUR = "var(--muted-foreground)"

function x(column: number): number {
  return column * LANE_WIDTH + LANE_WIDTH / 2
}

/** A vertical line, or a curve easing from one column to another. */
function segmentPath(segment: GraphSegment, fromY: number, toY: number) {
  const startX = x(segment.from)
  const endX = x(segment.to)
  if (startX === endX) {
    return `M ${startX} ${fromY} L ${endX} ${toY}`
  }
  const bend = (fromY + toY) / 2
  return `M ${startX} ${fromY} C ${startX} ${bend} ${endX} ${bend} ${endX} ${toY}`
}

interface GraphCellProps {
  /** Null in a search's flat list: a dot, no lanes. */
  readonly row: GraphRow | null
  /** The graph column's width, in pixels: lanes beyond it are clipped. */
  readonly width: number
  readonly isMerge: boolean
  /**
   * What stands left of the row, whose line runs to the node: a branch's
   * label, the lane's branch shown only with the row, or nothing.
   */
  readonly tipLine: TipLine
}

type TipLine = "label" | "lane" | "none"

/** How a segment is stroked: its lane's colour, or a stash's dashes. */
function strokeOf(segment: GraphSegment) {
  return segment.line === "dashed"
    ? { stroke: STASH_COLOUR, strokeDasharray: STASH_DASHES }
    : { stroke: laneColour(segment.colour) }
}

/**
 * One row of the graph: the halves of the lanes that cross it, and the
 * commit's node, or a stash's hollow dashed square. Decorative: the row's
 * text says what the commit is.
 */
export function GraphCell({ row, width, isMerge, tipLine }: GraphCellProps) {
  const column = row?.column ?? 0
  const colour = laneColour(row?.colour ?? 0)
  return (
    <svg
      aria-hidden
      width={width}
      height={ROW_HEIGHT}
      className="shrink-0 overflow-hidden"
    >
      {row?.top.map((segment) => (
        <path
          key={`top-${segment.from}-${segment.to}`}
          d={segmentPath(segment, 0, MIDDLE)}
          strokeWidth={LINE_WIDTH}
          fill="none"
          {...strokeOf(segment)}
        />
      ))}
      {row?.bottom.map((segment) => (
        <path
          key={`bottom-${segment.from}-${segment.to}`}
          d={segmentPath(segment, MIDDLE, ROW_HEIGHT)}
          strokeWidth={LINE_WIDTH}
          fill="none"
          {...strokeOf(segment)}
        />
      ))}
      {tipLine !== "none" && (
        <path
          d={`M 0 ${MIDDLE} L ${x(column)} ${MIDDLE}`}
          stroke={colour}
          strokeWidth={LINE_WIDTH}
          {...(tipLine === "lane" && {
            strokeDasharray: LANE_LINE_DASHES,
            className: SHOWN_WITH_ROW,
          })}
        />
      )}
      {row?.node === "stash" ? (
        <rect
          x={x(column) - STASH_HALF_SIDE}
          y={MIDDLE - STASH_HALF_SIDE}
          width={STASH_HALF_SIDE * 2}
          height={STASH_HALF_SIDE * 2}
          rx={1}
          fill="var(--background)"
          stroke={STASH_COLOUR}
          strokeWidth={LINE_WIDTH}
          strokeDasharray={STASH_DASHES}
        />
      ) : (
        <circle
          cx={x(column)}
          cy={MIDDLE}
          r={isMerge ? MERGE_RADIUS : NODE_RADIUS}
          fill={isMerge ? "var(--background)" : colour}
          stroke={colour}
          strokeWidth={LINE_WIDTH}
        />
      )}
    </svg>
  )
}

interface PinnedCellProps {
  /** The column of HEAD, which the pinned row stands above. */
  readonly column: number
  /** The graph column's width, in pixels. */
  readonly width: number
}

/**
 * A pinned row's place in the graph: a hollow, dashed node above HEAD's
 * lane, for work not committed yet. Decorative, as a commit's node.
 */
export function PinnedCell({ column, width }: PinnedCellProps) {
  return (
    <svg
      aria-hidden
      width={width}
      height={ROW_HEIGHT}
      className="shrink-0 overflow-hidden text-muted-foreground"
    >
      <path
        d={`M ${x(column)} ${MIDDLE + NODE_RADIUS} L ${x(column)} ${ROW_HEIGHT}`}
        stroke="currentColor"
        strokeWidth={LINE_WIDTH}
        strokeDasharray="2 2"
      />
      <circle
        cx={x(column)}
        cy={MIDDLE}
        r={NODE_RADIUS}
        fill="var(--background)"
        stroke="currentColor"
        strokeWidth={LINE_WIDTH}
        strokeDasharray="2 2"
      />
    </svg>
  )
}
