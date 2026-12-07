import { describe, expect, it } from "vitest"

import { parseTagName } from "./tag"

describe("parseTagName", () => {
  it("accepts the names git accepts", () => {
    expect(parseTagName("v1.0.0")).toBe("v1.0.0")
    expect(parseTagName("release/2025-01")).toBe("release/2025-01")
    expect(parseTagName("HEAD")).toBe("HEAD")
  })

  it("refuses what git refuses, and what it would read as an option", () => {
    for (const text of ["", "-d", "--all", "a..b", "v1^", "with space"]) {
      expect(parseTagName(text)).toBeNull()
    }
  })
})
