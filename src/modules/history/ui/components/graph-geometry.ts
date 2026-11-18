import type { LaneColour } from "../../domain/lane-layout"

/** A column's width, and a row's height, in pixels. */
export const LANE_WIDTH = 14
export const ROW_HEIGHT = 28

/** Beyond this many columns the graph's cell clips: the text keeps room. */
export const MAX_VISIBLE_COLUMNS = 12

/** A lane colour, as its token in index.css (dark and light alike). */
export function laneColour(colour: LaneColour): string {
  return `var(--graph-lane-${colour})`
}
