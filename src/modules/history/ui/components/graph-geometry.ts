import type { LaneColour } from "../../domain/lane-layout"

/** A row's height, in pixels. */
export const ROW_HEIGHT = 28

/** A lane colour, as its token in index.css (dark and light alike). */
export function laneColour(colour: LaneColour): string {
  return `var(--graph-lane-${colour})`
}

/**
 * Marks a commit's row as the group its lane's label answers to. Literal
 * class names, so Tailwind finds them.
 */
export const COMMIT_ROW_GROUP = "group/commit"

/**
 * Hidden until the pointer is over the commit's row, or the row is
 * selected: CSS alone, so hovering re-renders nothing.
 */
export const SHOWN_WITH_ROW =
  "invisible group-hover/commit:visible group-aria-selected/commit:visible"
