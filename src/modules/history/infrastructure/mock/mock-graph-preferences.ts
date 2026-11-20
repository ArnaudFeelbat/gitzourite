import type { GraphPreferences } from "../../application/ports/graph-preferences"
import { AUTO_GRAPH_WIDTH, type GraphWidth } from "../../domain/graph-width"

/** Keeps the graph's width in memory, for as long as the page lives. */
export class MockGraphPreferences implements GraphPreferences {
  #kept: GraphWidth

  constructor(initial: GraphWidth = AUTO_GRAPH_WIDTH) {
    this.#kept = initial
  }

  loadGraphWidth(): Promise<GraphWidth> {
    return Promise.resolve(this.#kept)
  }

  saveGraphWidth(width: GraphWidth): Promise<void> {
    this.#kept = width
    return Promise.resolve()
  }
}
