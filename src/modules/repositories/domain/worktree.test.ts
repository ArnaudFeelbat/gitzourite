import { describe, expect, it } from "vitest"

import { parseBranchName, type BranchName } from "@/shared/domain"

import { parseRepositoryPath, type RepositoryPath } from "./path"
import {
  suggestedWorktreeFolderName,
  worktreeHolding,
  type Worktree,
} from "./worktree"

function path(text: string): RepositoryPath {
  const parsed = parseRepositoryPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function branch(text: string): BranchName {
  const parsed = parseBranchName(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

const WORKTREES: readonly Worktree[] = [
  { path: path("/a/canopee"), branch: branch("main") },
  { path: path("/a/canopee-detached"), branch: null },
  { path: path("/a/canopee-feat"), branch: branch("feat/x") },
]

describe("worktreeHolding", () => {
  it("finds the work tree where a branch is checked out", () => {
    expect(worktreeHolding(WORKTREES, "feat/x")).toEqual(WORKTREES[2])
    expect(worktreeHolding(WORKTREES, "main")).toEqual(WORKTREES[0])
  })

  it("finds none for a branch checked out nowhere", () => {
    expect(worktreeHolding(WORKTREES, "feat/y")).toBeNull()
  })
})

describe("suggestedWorktreeFolderName", () => {
  it.each([
    ["canopee", "main", "canopee-main"],
    ["canopee", "feat/export-pdf", "canopee-feat-export-pdf"],
    ["canopee", "fix/été", "canopee-fix-été"],
    ["canopee", "a//b\\c:d e", "canopee-a-b-c-d-e"],
    ["canopee", "3f2a9c1", "canopee-3f2a9c1"],
    [".config", "x/", "config-x"],
    ["", "-", "worktree"],
  ])("offers %j and %j as %j", (repositoryName, label, name) => {
    expect(suggestedWorktreeFolderName(repositoryName, label)).toBe(name)
  })
})
