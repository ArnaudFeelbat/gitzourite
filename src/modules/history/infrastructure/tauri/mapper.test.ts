import { describe, expect, it } from "vitest"

import { graphWidthFromDto, graphWidthToDto } from "./mapper"

describe("graphWidthFromDto", () => {
  it("round-trips a set width through graphWidthToDto", () => {
    const dto = {
      version: 1 as const,
      width: { kind: "set" as const, pixels: 84 },
    }

    expect(graphWidthToDto(graphWidthFromDto(dto))).toEqual(dto)
  })

  it("reads the automatic width", () => {
    expect(graphWidthFromDto({ version: 1, width: { kind: "auto" } })).toEqual({
      kind: "auto",
    })
  })
})

describe("graphWidthToDto", () => {
  it("versions what it writes", () => {
    expect(graphWidthToDto({ kind: "auto" })).toEqual({
      version: 1,
      width: { kind: "auto" },
    })
  })
})
