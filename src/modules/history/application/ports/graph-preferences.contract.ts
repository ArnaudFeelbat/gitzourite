import { describe, expect, it } from "vitest"

import { AUTO_GRAPH_WIDTH, type GraphWidth } from "../../domain/graph-width"

import type { GraphPreferences } from "./graph-preferences"

const DRAGGED: GraphWidth = { kind: "set", pixels: 96 }

/** What every GraphPreferences must do. Each fixture starts with nothing kept. */
export function describeGraphPreferencesContract(
  createPreferences: () => GraphPreferences
): void {
  describe("GraphPreferences contract", () => {
    it("loads the automatic width when nothing was kept", async () => {
      expect(await createPreferences().loadGraphWidth()).toEqual(
        AUTO_GRAPH_WIDTH
      )
    })

    it("loads the width it kept", async () => {
      const preferences = createPreferences()

      await preferences.saveGraphWidth(DRAGGED)

      expect(await preferences.loadGraphWidth()).toEqual(DRAGGED)
    })

    it("keeps the last width saved", async () => {
      const preferences = createPreferences()

      await preferences.saveGraphWidth(DRAGGED)
      await preferences.saveGraphWidth(AUTO_GRAPH_WIDTH)

      expect(await preferences.loadGraphWidth()).toEqual(AUTO_GRAPH_WIDTH)
    })
  })
}
