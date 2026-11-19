import { describe, expect, it } from "vitest"

import {
  isProtectedBranch,
  parseBranchName,
  type BranchName,
} from "./branch-name"

function name(text: string): BranchName {
  const parsed = parseBranchName(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

describe("isProtectedBranch", () => {
  it("protects main and master only", () => {
    expect(isProtectedBranch(name("main"))).toBe(true)
    expect(isProtectedBranch(name("master"))).toBe(true)
    expect(isProtectedBranch(name("feat/main"))).toBe(false)
  })
})
