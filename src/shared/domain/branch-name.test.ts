import { describe, expect, it } from "vitest"

import { branchNameProblem, parseBranchName } from "./branch-name"

describe("branchNameProblem", () => {
  it.each([
    "main",
    "feat/export-pdf",
    "fix/été",
    "release-1.2",
    "a/b/c",
    "x@y",
  ])("accepts %s, as git does", (text) => {
    expect(branchNameProblem(text)).toBeNull()
    expect(parseBranchName(text)).toBe(text)
  })

  it.each([
    ["", "empty"],
    ["-x", "starts-with-dash"],
    ["my branch", "whitespace"],
    ["tab\tbed", "whitespace"],
    ["a..b", "double-dot"],
    ["/feat", "misplaced-slash"],
    ["feat/", "misplaced-slash"],
    ["feat//x", "misplaced-slash"],
    [".hidden", "misplaced-dot"],
    ["feat/.x", "misplaced-dot"],
    ["ends.", "misplaced-dot"],
    ["feat.lock", "lock-suffix"],
    ["feat.lock/x", "lock-suffix"],
    ["a@{1}", "at-brace"],
    ["@", "reserved"],
    ["HEAD", "reserved"],
  ] as const)("refuses %j: %s", (text, kind) => {
    expect(branchNameProblem(text)).toEqual({ kind })
    expect(parseBranchName(text)).toBeNull()
  })

  it.each(["~", "^", ":", "?", "*", "[", "\\"])(
    "names the forbidden character %s",
    (character) => {
      expect(branchNameProblem(`feat${character}x`)).toEqual({
        kind: "forbidden-character",
        character,
      })
    }
  )
})
