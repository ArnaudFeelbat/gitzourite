import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "@/modules/history"

import { chronologicalOrder } from "./cherry-pick"

function sha(digit: string): CommitSha {
  const parsed = parseCommitSha(digit.repeat(40))
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function commit(digit: string, at: string, parents: readonly string[] = []) {
  return {
    sha: sha(digit),
    parents: parents.map(sha),
    committedAt: new Date(at),
  }
}

describe("chronologicalOrder", () => {
  it("applies the oldest committed first, whatever the order given", () => {
    const newer = commit("a", "2026-03-02T10:00:00Z")
    const older = commit("b", "2026-03-01T10:00:00Z")

    expect(chronologicalOrder([newer, older])).toEqual([older, newer])
  })

  it("applies an ancestor before its descendant, even committed later", () => {
    // A clock that was wrong: the child claims an earlier date.
    const parent = commit("a", "2026-03-02T10:00:00Z")
    const child = commit("b", "2026-03-01T10:00:00Z", ["a"])

    expect(chronologicalOrder([child, parent])).toEqual([parent, child])
  })

  it("follows ancestry through the commits given only", () => {
    const grandparent = commit("a", "2026-03-03T10:00:00Z")
    const parent = commit("b", "2026-03-02T10:00:00Z", ["a"])
    const child = commit("c", "2026-03-01T10:00:00Z", ["b"])

    expect(chronologicalOrder([child, parent, grandparent])).toEqual([
      grandparent,
      parent,
      child,
    ])
  })

  it("keeps the order given between commits of the same date", () => {
    const first = commit("a", "2026-03-01T10:00:00Z")
    const second = commit("b", "2026-03-01T10:00:00Z")

    expect(chronologicalOrder([second, first])).toEqual([second, first])
  })
})
