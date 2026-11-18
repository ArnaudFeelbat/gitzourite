import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch } from "@/test/branches"

import {
  headBranch,
  remoteBranchesByRemote,
  remoteBranchLabel,
  type LocalBranch,
} from "./branch"

const TIP = parseCommitSha("a".repeat(40))

function local(name: string, isHead: boolean): LocalBranch {
  if (TIP === null) throw new Error("fixture")
  return { name: branch(name), tip: TIP, isHead, upstream: null }
}

describe("headBranch", () => {
  it("is the branch HEAD points at", () => {
    const develop = local("develop", true)

    expect(
      headBranch({ local: [local("main", false), develop], remote: [] })
    ).toBe(develop)
  })

  it("is null on a detached HEAD", () => {
    expect(headBranch({ local: [local("main", false)], remote: [] })).toBe(null)
  })
})

describe("remoteBranchesByRemote", () => {
  it("groups the remote branches under their remote, in order", () => {
    if (TIP === null) throw new Error("fixture")
    const remote = (name: string, branchName: string) => ({
      remote: name,
      name: branch(branchName),
      tip: TIP,
    })

    expect(
      remoteBranchesByRemote([
        remote("origin", "main"),
        remote("origin", "feat/x"),
        remote("upstream", "main"),
      ])
    ).toEqual([
      {
        remote: "origin",
        branches: [remote("origin", "main"), remote("origin", "feat/x")],
      },
      { remote: "upstream", branches: [remote("upstream", "main")] },
    ])
  })
})

describe("remoteBranchLabel", () => {
  it("is the remote and the name, as git prints them", () => {
    expect(
      remoteBranchLabel({ remote: "origin", name: branch("feat/x") })
    ).toBe("origin/feat/x")
  })
})
