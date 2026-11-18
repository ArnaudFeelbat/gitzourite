import { describe, expect, it } from "vitest"

import { asksToFocusGraph, focusGraphState } from "./graph-focus"

describe("asksToFocusGraph", () => {
  it("reads the state a screen hands the keyboard back with", () => {
    expect(asksToFocusGraph(focusGraphState)).toBe(true)
  })

  it("ignores any other navigation state", () => {
    expect(asksToFocusGraph(null)).toBe(false)
    expect(asksToFocusGraph(undefined)).toBe(false)
    expect(asksToFocusGraph("gitzourite.focusGraph")).toBe(false)
    expect(asksToFocusGraph({ "gitzourite.focusGraph": "yes" })).toBe(false)
  })
})
