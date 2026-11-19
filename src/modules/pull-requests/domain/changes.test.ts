import { describe, expect, it } from "vitest"

import { summaryOf } from "./changes"

describe("summaryOf", () => {
  it("keeps a one-line message whole", () => {
    expect(summaryOf("Fix the toolbar")).toBe("Fix the toolbar")
  })

  it("keeps the first line of a longer message", () => {
    expect(summaryOf("Fix the toolbar\n\nIt overflowed.")).toBe(
      "Fix the toolbar"
    )
  })

  it("is empty for a message that starts with a blank line", () => {
    expect(summaryOf("\nbody")).toBe("")
  })
})
