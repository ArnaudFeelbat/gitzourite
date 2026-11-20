import { describe, expect, it } from "vitest"

import {
  changedFileCount,
  changeIn,
  diffRequestOf,
  isClean,
  untrackedFileCount,
  type FileChange,
  type WorkingCopyStatus,
} from "./working-copy-status"

const MODIFIED: FileChange = { status: "modified", path: "a.ts", oldPath: null }
const UNTRACKED: FileChange = {
  status: "untracked",
  path: "notes.md",
  oldPath: null,
}
const RENAMED: FileChange = {
  status: "renamed",
  path: "b.ts",
  oldPath: "old/b.ts",
}

const STATUS: WorkingCopyStatus = {
  staged: [MODIFIED, RENAMED],
  unstaged: [MODIFIED, UNTRACKED],
  conflicted: [{ path: "c.ts", kind: "both-modified" }],
}

describe("changedFileCount", () => {
  it("counts a partly staged file once, and unmerged files too", () => {
    expect(changedFileCount(STATUS)).toBe(4)
  })

  it("is zero for a clean working copy", () => {
    const clean = { staged: [], unstaged: [], conflicted: [] }

    expect(changedFileCount(clean)).toBe(0)
    expect(isClean(clean)).toBe(true)
    expect(isClean(STATUS)).toBe(false)
  })
})

describe("untrackedFileCount", () => {
  it("counts only the files git does not track", () => {
    expect(untrackedFileCount(STATUS)).toBe(1)
  })
})

describe("diffRequestOf", () => {
  it("reads a staged change from the index, with its old path", () => {
    expect(diffRequestOf(RENAMED, "staged")).toEqual({
      path: "b.ts",
      oldPath: "old/b.ts",
      side: "staged",
    })
  })

  it("reads an unstaged change from the work tree, and an untracked file whole", () => {
    expect(diffRequestOf(MODIFIED, "unstaged").side).toBe("unstaged")
    expect(diffRequestOf(UNTRACKED, "unstaged").side).toBe("untracked")
  })
})

describe("changeIn", () => {
  it("finds a path in one area only", () => {
    expect(changeIn(STATUS, "staged", "b.ts")).toBe(RENAMED)
    expect(changeIn(STATUS, "unstaged", "b.ts")).toBeNull()
  })
})
