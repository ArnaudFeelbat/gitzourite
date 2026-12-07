import { describe, expect, it } from "vitest"

import { stashPlace } from "./stash"

describe("stashPlace", () => {
  it("names a stash by its place, as git does", () => {
    expect(stashPlace({ index: 0 })).toBe("stash@{0}")
    expect(stashPlace({ index: 12 })).toBe("stash@{12}")
  })
})
