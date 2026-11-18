import { describe, expect, it } from "vitest"

import {
  branchNameProblem,
  isProtectedBranch,
  parseBranchName,
  type BranchName,
} from "./branch-name"

function name(text: string): BranchName {
  const parsed = parseBranchName(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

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

describe("isProtectedBranch", () => {
  it("protects main and master only", () => {
    expect(isProtectedBranch(name("main"))).toBe(true)
    expect(isProtectedBranch(name("master"))).toBe(true)
    expect(isProtectedBranch(name("feat/main"))).toBe(false)
  })
})
