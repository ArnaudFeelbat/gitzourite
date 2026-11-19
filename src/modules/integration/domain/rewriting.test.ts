import { describe, expect, it } from "vitest"

import { rewordBlocker } from "./rewriting"

const ORIGINAL = { summary: "Read the refs", description: "Once per tab." }

describe("rewordBlocker", () => {
  it("asks for a summary", () => {
    expect(rewordBlocker(null, ORIGINAL)).toBe("summary-missing")
  })

  it("refuses the message the commit has already", () => {
    expect(rewordBlocker({ ...ORIGINAL }, ORIGINAL)).toBe("unchanged")
  })

  it("accepts a new summary or a new description", () => {
    expect(rewordBlocker({ ...ORIGINAL, summary: "Read refs" }, ORIGINAL)).toBe(
      null
    )
    expect(rewordBlocker({ ...ORIGINAL, description: "" }, ORIGINAL)).toBe(null)
  })
})
