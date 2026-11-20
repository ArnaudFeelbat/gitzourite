import type { LaneColour } from "../../domain/lane-layout"

/** A row's height, in pixels. */
export const ROW_HEIGHT = 28

/** A lane colour, as its token in index.css (dark and light alike). */
export function laneColour(colour: LaneColour): string {
  return `var(--graph-lane-${colour})`
}
