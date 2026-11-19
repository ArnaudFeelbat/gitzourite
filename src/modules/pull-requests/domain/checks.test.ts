import { describe, expect, it } from "vitest"

import {
  combineChecks,
  rollUpChecks,
  type Check,
  type CheckState,
} from "./checks"

function check(name: string, state: CheckState): Check {
  return { name, state, url: null }
}

describe("combineChecks", () => {
  it("lists check runs and commit statuses as one list, by name", () => {
    expect(
      combineChecks(
        [check("lint", "success"), check("build", "pending")],
        [check("deploy", "failure")]
      ).map(({ name }) => name)
    ).toEqual(["build", "deploy", "lint"])
  })

  it("keeps a run and a status that share a name", () => {
    expect(
      combineChecks([check("ci", "success")], [check("ci", "failure")])
    ).toHaveLength(2)
  })
})

describe("rollUpChecks", () => {
  it("is none without a check", () => {
    expect(rollUpChecks([])).toBe("none")
  })

  it("passes when every check succeeded", () => {
    expect(rollUpChecks([check("a", "success"), check("b", "success")])).toBe(
      "passing"
    )
  })

  it("lets neutral and skipped checks pass", () => {
    expect(
      rollUpChecks([
        check("a", "success"),
        check("b", "neutral"),
        check("c", "skipped"),
      ])
    ).toBe("passing")
  })

  it("is pending while one still runs", () => {
    expect(rollUpChecks([check("a", "success"), check("b", "pending")])).toBe(
      "pending"
    )
  })

  it("fails as soon as one failed, even while others run", () => {
    expect(rollUpChecks([check("a", "pending"), check("b", "failure")])).toBe(
      "failing"
    )
  })

  it("counts a cancelled check as failing", () => {
    expect(rollUpChecks([check("a", "success"), check("b", "cancelled")])).toBe(
      "failing"
    )
  })
})
