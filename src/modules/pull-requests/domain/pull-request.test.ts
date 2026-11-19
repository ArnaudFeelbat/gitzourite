import { describe, expect, it } from "vitest"

import {
  canMerge,
  parsePullRequestNumber,
  type Mergeability,
} from "./pull-request"

describe("parsePullRequestNumber", () => {
  it("accepts a positive integer", () => {
    expect(parsePullRequestNumber(42)).toBe(42)
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    "refuses %d",
    (value) => {
      expect(parsePullRequestNumber(value)).toBeNull()
    }
  )
})

describe("canMerge", () => {
  it.each<[Mergeability, boolean]>([
    ["clean", true],
    ["unstable", true],
    ["checking", false],
    ["behind", false],
    ["blocked", false],
    ["conflicting", false],
    ["draft", false],
  ])("offers to merge a %s pull request: %s", (mergeability, expected) => {
    expect(canMerge(mergeability)).toBe(expected)
  })
})
