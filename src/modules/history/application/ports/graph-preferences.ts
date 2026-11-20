import type { GraphWidth } from "../../domain/graph-width"

/**
 * Keeps the graph column's width between launches. What it cannot read
 * loads as AUTO_GRAPH_WIDTH: a lost preference must not keep the history
 * from showing. Fails by rejecting with a GatewayError.
 */
export interface GraphPreferences {
  loadGraphWidth(): Promise<GraphWidth>
  saveGraphWidth(width: GraphWidth): Promise<void>
}
