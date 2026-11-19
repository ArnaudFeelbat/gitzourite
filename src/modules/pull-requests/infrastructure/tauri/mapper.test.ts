import { describe, expect, it } from "vitest"

import { foundTokenFromDto, MalformedAnswer } from "./mapper"

describe("foundTokenFromDto", () => {
  it("reads no token", () => {
    expect(foundTokenFromDto(null)).toBeNull()
  })

  it("reads a token and where it came from", () => {
    expect(foundTokenFromDto({ token: "gho_abc", source: "gh" })).toEqual({
      token: "gho_abc",
      source: "gh",
    })
  })

  it("refuses a token holding spaces, without quoting it", () => {
    const read = () =>
      foundTokenFromDto({ token: "gho_ab cd", source: "keychain" })

    expect(read).toThrow(MalformedAnswer)
    expect(read).not.toThrow(/gho_ab/)
  })
})
