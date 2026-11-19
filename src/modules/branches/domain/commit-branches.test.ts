import { describe, expect, it } from "vitest"

import { branch } from "@/test/branches"

import { commitBranchLabels, trackedRemoteBranch } from "./commit-branches"

describe("trackedRemoteBranch", () => {
  it("is the upstream when it is on a remote", () => {
    const upstream = { remote: "origin", name: branch("feat/x") }

    expect(trackedRemoteBranch(upstream)).toBe(upstream)
  })

  it("is null with no upstream or a local one", () => {
    expect(trackedRemoteBranch(null)).toBeNull()
    expect(
      trackedRemoteBranch({ remote: ".", name: branch("main") })
    ).toBeNull()
  })
})

describe("commitBranchLabels", () => {
  const featX = {
    name: branch("feat/x"),
    isHead: false,
    tracked: { remote: "origin", name: branch("feat/x") },
  }

  it("lists the local branches, then the remote ones none of them tracks", () => {
    const main = { name: branch("main"), isHead: true, tracked: null }

    expect(
      commitBranchLabels(
        [featX, main],
        [
          { remote: "origin", name: branch("feat/x") },
          { remote: "origin", name: branch("hotfix") },
          { remote: "upstream", name: branch("feat/x") },
        ]
      )
    ).toEqual([
      { kind: "local", branch: featX },
      { kind: "local", branch: main },
      { kind: "remote", branch: { remote: "origin", name: "hotfix" } },
      { kind: "remote", branch: { remote: "upstream", name: "feat/x" } },
    ])
  })

  it("is empty for a commit no branch points at", () => {
    expect(commitBranchLabels([], [])).toEqual([])
  })
})
