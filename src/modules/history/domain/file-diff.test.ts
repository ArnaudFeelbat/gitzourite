import { describe, expect, it } from "vitest"

import { diffRows, type DiffLine } from "./file-diff"

const LINE: DiffLine = {
  kind: "addition",
  content: "const a = 1",
  oldNumber: null,
  newNumber: 1,
  noNewline: false,
}

describe("diffRows", () => {
  it("puts each hunk's header before its lines", () => {
    expect(
      diffRows([
        { header: "@@ -0,0 +1 @@", lines: [LINE] },
        { header: "@@ -9 +10 @@", lines: [] },
      ])
    ).toEqual([
      { kind: "hunk", header: "@@ -0,0 +1 @@" },
      { kind: "line", line: LINE },
      { kind: "hunk", header: "@@ -9 +10 @@" },
    ])
  })
})
