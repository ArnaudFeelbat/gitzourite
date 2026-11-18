import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch } from "@/test/branches"

import {
  forcePushLease,
  headBranch,
  pushDestination,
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

describe("forcePushLease", () => {
  const sha = (digit: string) => {
    const parsed = parseCommitSha(digit.repeat(40))
    if (parsed === null) throw new Error("fixture")
    return parsed
  }

  it("is the tip of the remote branch the upstream names, as last fetched", () => {
    const tracking: LocalBranch = {
      ...local("feat/x", false),
      upstream: {
        remote: "origin",
        name: branch("feat/y"),
        state: { kind: "tracking", ahead: 1, behind: 1 },
      },
    }
    const list = {
      local: [tracking],
      remote: [
        { remote: "origin", name: branch("feat/x"), tip: sha("b") },
        { remote: "origin", name: branch("feat/y"), tip: sha("c") },
      ],
    }

    expect(forcePushLease(list, tracking)).toBe(sha("c"))
    expect(pushDestination(tracking)).toEqual({
      remote: "origin",
      name: "feat/y",
    })
  })

  it("is origin's branch of the same name for a branch with no upstream", () => {
    const plain = local("feat/x", false)

    expect(
      forcePushLease(
        {
          local: [plain],
          remote: [{ remote: "origin", name: branch("feat/x"), tip: sha("d") }],
        },
        plain
      )
    ).toBe(sha("d"))
  })

  it("is null when the remote branch was never fetched", () => {
    const plain = local("feat/x", false)

    expect(forcePushLease({ local: [plain], remote: [] }, plain)).toBeNull()
  })
})
