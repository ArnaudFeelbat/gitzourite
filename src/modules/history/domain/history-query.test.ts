import { describe, expect, it } from "vitest"

import { DEFAULT_HISTORY_QUERY, isSearch } from "./history-query"

describe("isSearch", () => {
  it("reads blank text as no search", () => {
    expect(isSearch({ ...DEFAULT_HISTORY_QUERY, text: "  " })).toBe(false)
    expect(isSearch({ ...DEFAULT_HISTORY_QUERY, text: "fix" })).toBe(true)
  })
})
