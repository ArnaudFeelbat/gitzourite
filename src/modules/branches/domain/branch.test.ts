import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch } from "@/test/branches"

import { headBranch, type LocalBranch } from "./branch"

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
