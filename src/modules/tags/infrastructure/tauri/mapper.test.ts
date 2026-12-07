import { describe, expect, it } from "vitest"

import { MalformedAnswer, tagsFromDto } from "./mapper"

const SHA = "a".repeat(40)

describe("tagsFromDto", () => {
  it("maps each tag to its name and commit", () => {
    expect(tagsFromDto([{ name: "v1.0", target: SHA }])).toEqual([
      { name: "v1.0", target: SHA },
    ])
  })

  it("refuses a name git would refuse", () => {
    expect(() => tagsFromDto([{ name: "a..b", target: SHA }])).toThrow(
      MalformedAnswer
    )
  })

  it("refuses an abbreviated commit id", () => {
    expect(() => tagsFromDto([{ name: "v1", target: "abc123" }])).toThrow(
      MalformedAnswer
    )
  })
})
