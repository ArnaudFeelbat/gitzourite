import { describe, expect, it } from "vitest"

import {
  AUTO_GRAPH_WIDTH,
  LANE_WIDTH,
  MAX_AUTO_LANES,
  graphColumnWidth,
  resizedGraph,
} from "./graph-width"

describe("graphColumnWidth", () => {
  it("fits the lanes when automatic", () => {
    expect(graphColumnWidth(AUTO_GRAPH_WIDTH, 3)).toBe(3 * LANE_WIDTH)
  })

  it("keeps one lane for a history without any", () => {
    expect(graphColumnWidth(AUTO_GRAPH_WIDTH, 0)).toBe(LANE_WIDTH)
  })

  it("caps the automatic width, so the text keeps room", () => {
    expect(graphColumnWidth(AUTO_GRAPH_WIDTH, 40)).toBe(
      MAX_AUTO_LANES * LANE_WIDTH
    )
  })

  it("goes past the cap once set wider", () => {
    expect(graphColumnWidth({ kind: "set", pixels: 300 }, 40)).toBe(300)
  })

  it("shows no more than the lanes there are", () => {
    expect(graphColumnWidth({ kind: "set", pixels: 300 }, 4)).toBe(
      4 * LANE_WIDTH
    )
  })

  it("shows at least one lane", () => {
    expect(graphColumnWidth({ kind: "set", pixels: 2 }, 4)).toBe(LANE_WIDTH)
  })
})

describe("resizedGraph", () => {
  it("sets the width dragged to, in whole pixels", () => {
    expect(resizedGraph(50.4, 10, 500)).toEqual({ kind: "set", pixels: 50 })
  })

  it("stops at every lane", () => {
    expect(resizedGraph(500, 5, 1000)).toEqual({
      kind: "set",
      pixels: 5 * LANE_WIDTH,
    })
  })

  it("stops where the text would get too narrow", () => {
    expect(resizedGraph(500, 40, 200)).toEqual({ kind: "set", pixels: 200 })
  })

  it("stops at one lane", () => {
    expect(resizedGraph(-20, 40, 200)).toEqual({
      kind: "set",
      pixels: LANE_WIDTH,
    })
  })
})
