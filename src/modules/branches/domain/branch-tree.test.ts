import { describe, expect, it } from "vitest"

import { branchTree, matchesFilter } from "./branch-tree"

const byName = (name: string) => name

describe("branchTree", () => {
  it("puts branches in folders named by their prefixes, folders first", () => {
    expect(
      branchTree(["develop", "feat/ui/tabs", "feat/x", "main"], byName)
    ).toEqual([
      {
        kind: "folder",
        label: "feat",
        path: "feat",
        children: [
          {
            kind: "folder",
            label: "ui",
            path: "feat/ui",
            children: [{ kind: "branch", label: "tabs", leaf: "feat/ui/tabs" }],
          },
          { kind: "branch", label: "x", leaf: "feat/x" },
        ],
      },
      { kind: "branch", label: "develop", leaf: "develop" },
      { kind: "branch", label: "main", leaf: "main" },
    ])
  })

  it("is empty for no branch", () => {
    expect(branchTree([], byName)).toEqual([])
  })
})

describe("matchesFilter", () => {
  it("matches a part of the name, ignoring case and surrounding blanks", () => {
    expect(matchesFilter("feat/Export-PDF", " export ")).toBe(true)
    expect(matchesFilter("main", "feat")).toBe(false)
    expect(matchesFilter("main", "")).toBe(true)
  })
})
