import { describe, expect, it } from "vitest"

import { lineTotals } from "./commit-detail"

describe("lineTotals", () => {
  it("adds up the lines, leaving binary files out", () => {
    expect(
      lineTotals([
        {
          status: "modified",
          path: "a.ts",
          oldPath: null,
          additions: 3,
          deletions: 1,
        },
        {
          status: "added",
          path: "logo.png",
          oldPath: null,
          additions: null,
          deletions: null,
        },
        {
          status: "deleted",
          path: "b.ts",
          oldPath: null,
          additions: 0,
          deletions: 7,
        },
      ])
    ).toEqual({ additions: 3, deletions: 8 })
  })
})
