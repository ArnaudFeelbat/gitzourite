import { describe, expect, it } from "vitest"

import {
  branchListFromDto,
  checkedOutFromDto,
  commitShaFromDto,
  MalformedAnswer,
  pushedFromDto,
} from "./mapper"

const TIP = "a".repeat(40)

describe("branchListFromDto", () => {
  it("reads ahead and behind, and a gone upstream", () => {
    const list = branchListFromDto({
      local: [
        {
          name: "feat/x",
          tip: TIP,
          head: true,
          upstream: {
            remote: "origin",
            name: "feat/x",
            gone: false,
            ahead: 2,
            behind: 1,
          },
        },
        {
          name: "fix/y",
          tip: TIP,
          head: false,
          upstream: {
            remote: "origin",
            name: "fix/y",
            gone: true,
            ahead: 0,
            behind: 0,
          },
        },
      ],
      remote: [{ remote: "upstream/team", name: "main", tip: TIP }],
    })

    expect(list.local.map(({ upstream }) => upstream?.state)).toEqual([
      { kind: "tracking", ahead: 2, behind: 1 },
      { kind: "gone" },
    ])
    expect(list.local[0]?.isHead).toBe(true)
    expect(list.remote).toEqual([
      { remote: "upstream/team", name: "main", tip: TIP },
    ])
  })

  it("refuses a tip that is not a full commit id", () => {
    expect(() =>
      branchListFromDto({
        local: [{ name: "main", tip: "abc", head: true, upstream: null }],
        remote: [],
      })
    ).toThrow(MalformedAnswer)
  })
})

describe("checkedOutFromDto and pushedFromDto", () => {
  it("brand the branch names", () => {
    expect(
      checkedOutFromDto({
        branch: "feat/x",
        created: true,
        update: { kind: "unchanged" },
      })
    ).toEqual({
      branch: "feat/x",
      created: true,
      update: { kind: "unchanged" },
    })
    expect(
      pushedFromDto({ remote: "origin", branch: "feat/x", upstreamSet: true })
    ).toEqual({ remote: "origin", branch: "feat/x", upstreamSet: true })
  })

  it("refuse a name git would refuse", () => {
    expect(() =>
      checkedOutFromDto({
        branch: "-x",
        created: false,
        update: { kind: "unchanged" },
      })
    ).toThrow(MalformedAnswer)
  })
})

describe("checkedOutFromDto's update", () => {
  const checkedOut = (
    update: Parameters<typeof checkedOutFromDto>[0]["update"]
  ) => checkedOutFromDto({ branch: "feat/x", created: false, update }).update

  it("brands the tips of a fast-forward", () => {
    const to = "b".repeat(40)

    expect(
      checkedOut({ kind: "fast-forwarded", from: TIP, to, commits: 3 })
    ).toEqual({ kind: "fast-forwarded", from: TIP, to, commits: 3 })
  })

  it("keeps how far apart a diverged branch is, and git's refusal", () => {
    expect(checkedOut({ kind: "diverged", ahead: 1, behind: 2 })).toEqual({
      kind: "diverged",
      ahead: 1,
      behind: 2,
    })
    expect(
      checkedOut({ kind: "fast-forward-refused", details: "error: no" })
    ).toEqual({ kind: "fast-forward-refused", details: "error: no" })
  })

  it("refuses a fast-forward whose tips are no full commit ids", () => {
    expect(() =>
      checkedOut({ kind: "fast-forwarded", from: "abc", to: TIP, commits: 1 })
    ).toThrow(MalformedAnswer)
  })
})

describe("commitShaFromDto", () => {
  it("brands a full commit id", () => {
    expect(commitShaFromDto(TIP)).toBe(TIP)
  })

  it("refuses what is not one", () => {
    expect(() => commitShaFromDto("abc")).toThrow(MalformedAnswer)
  })
})
