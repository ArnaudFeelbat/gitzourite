import { describe, expect, it } from "vitest"

import { MalformedAnswer, stashesFromDto, stashOutcomeFromDto } from "./mapper"

const SHA = "a".repeat(40)
const BASE = "b".repeat(40)

describe("stashesFromDto", () => {
  it("maps a stash, its date from Unix seconds", () => {
    expect(
      stashesFromDto([
        { index: 0, sha: SHA, base: BASE, message: "On main: idée", date: 1 },
      ])
    ).toEqual([
      {
        index: 0,
        sha: SHA,
        base: BASE,
        message: "On main: idée",
        date: new Date(1000),
      },
    ])
  })

  it("refuses an abbreviated commit id", () => {
    expect(() =>
      stashesFromDto([
        { index: 0, sha: "abc123", base: BASE, message: "", date: 1 },
      ])
    ).toThrow(MalformedAnswer)
  })
})

describe("stashOutcomeFromDto", () => {
  it("names the conflicted files", () => {
    expect(
      stashOutcomeFromDto({
        kind: "conflicted",
        conflicts: [{ path: "package.json", kind: "both-modified" }],
      })
    ).toEqual({ kind: "conflicted", conflicts: ["package.json"] })
  })

  it("reads an apply that went through", () => {
    expect(stashOutcomeFromDto({ kind: "applied" })).toEqual({
      kind: "applied",
    })
  })
})
