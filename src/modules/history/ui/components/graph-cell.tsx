import type { GraphRow, GraphSegment } from "../../domain/lane-layout"
import {
  LANE_WIDTH,
  MAX_VISIBLE_COLUMNS,
  ROW_HEIGHT,
  laneColour,
} from "./graph-geometry"

const NODE_RADIUS = 4.5
const MERGE_RADIUS = 3.5
const LINE_WIDTH = 2
const MIDDLE = ROW_HEIGHT / 2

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
  readonly columns: number
  readonly isMerge: boolean
}

/**
 * One row of the graph: the halves of the lanes that cross it, and the
 * commit's node. Decorative: the row's text says what the commit is.
 */
export function GraphCell({ row, columns, isMerge }: GraphCellProps) {
  const width = Math.min(Math.max(columns, 1), MAX_VISIBLE_COLUMNS) * LANE_WIDTH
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
          stroke={laneColour(segment.colour)}
          strokeWidth={LINE_WIDTH}
          fill="none"
        />
      ))}
      {row?.bottom.map((segment) => (
        <path
          key={`bottom-${segment.from}-${segment.to}`}
          d={segmentPath(segment, MIDDLE, ROW_HEIGHT)}
          stroke={laneColour(segment.colour)}
          strokeWidth={LINE_WIDTH}
          fill="none"
        />
      ))}
      <circle
        cx={x(column)}
        cy={MIDDLE}
        r={isMerge ? MERGE_RADIUS : NODE_RADIUS}
        fill={isMerge ? "var(--background)" : colour}
        stroke={colour}
        strokeWidth={LINE_WIDTH}
      />
    </svg>
  )
}
