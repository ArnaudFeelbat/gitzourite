/** A lane's width in the graph, in pixels: the unit its column is sized in. */
export const LANE_WIDTH = 14

/** Beyond this many lanes the automatic width clips: the text keeps room. */
export const MAX_AUTO_LANES = 12

/**
 * How wide the user wants the graph's column: as wide as its lanes, up to
 * a cap, or the pixels they dragged it to. Kept between launches, for
 * every repository alike.
 */
export type GraphWidth =
  { readonly kind: "auto" } | { readonly kind: "set"; readonly pixels: number }

export const AUTO_GRAPH_WIDTH: GraphWidth = { kind: "auto" }

/** The widest the column may be: all of the history's lanes. */
export function widestGraph(lanes: number): number {
  return Math.max(lanes, 1) * LANE_WIDTH
}

/**
 * The column's width, in pixels, for a history of `lanes` lanes: never
 * narrower than one lane, nor wider than every lane, whatever was set.
 */
export function graphColumnWidth(width: GraphWidth, lanes: number): number {
  const widest = widestGraph(lanes)
  if (width.kind === "auto") {
    return Math.min(widest, MAX_AUTO_LANES * LANE_WIDTH)
  }
  return Math.min(Math.max(width.pixels, LANE_WIDTH), widest)
}

/**
 * The width set by a drag or a key to `pixels`, kept within one lane,
 * every lane, and `room`: what the row leaves the graph before its text
 * would shrink below what it needs.
 */
export function resizedGraph(
  pixels: number,
  lanes: number,
  room: number
): GraphWidth {
  const widest = Math.min(widestGraph(lanes), room)
  return {
    kind: "set",
    pixels: Math.round(Math.max(Math.min(pixels, widest), LANE_WIDTH)),
  }
}
