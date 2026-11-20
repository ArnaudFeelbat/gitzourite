import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch } from "@/test/branches"

import {
  AUTO_FETCH_INTERVAL_MS,
  autoFetchTick,
  hasRemote,
  type AutoFetchState,
} from "./auto-fetch"
import type { LocalBranch, Upstream } from "./branch"

const TIP = parseCommitSha("a".repeat(40))
const SHOWN_AT = 1_000_000

function state(overrides: Partial<AutoFetchState>): AutoFetchState {
  return {
    now: SHOWN_AT,
    lastFetchAt: SHOWN_AT,
    fetching: false,
    hasRemote: true,
    ...overrides,
  }
}

function local(upstream: Upstream | null): LocalBranch {
  if (TIP === null) throw new Error("fixture")
  return { name: branch("develop"), tip: TIP, isHead: true, upstream }
}

describe("autoFetchTick", () => {
  it("fetches once the interval has gone by since the last fetch", () => {
    expect(
      autoFetchTick(state({ now: SHOWN_AT + AUTO_FETCH_INTERVAL_MS }))
    ).toEqual({ kind: "fetch" })
  })

  it("waits for what is left of the interval before then", () => {
    expect(autoFetchTick(state({ now: SHOWN_AT + 20_000 }))).toEqual({
      kind: "wait",
      delay: AUTO_FETCH_INTERVAL_MS - 20_000,
    })
  })

  it("skips a turn while a fetch runs", () => {
    expect(
      autoFetchTick(
        state({ now: SHOWN_AT + AUTO_FETCH_INTERVAL_MS, fetching: true })
      )
    ).toEqual({ kind: "wait", delay: AUTO_FETCH_INTERVAL_MS })
  })

  it("skips a turn when there is no remote", () => {
    expect(
      autoFetchTick(
        state({ now: SHOWN_AT + AUTO_FETCH_INTERVAL_MS, hasRemote: false })
      )
    ).toEqual({ kind: "wait", delay: AUTO_FETCH_INTERVAL_MS })
  })
})

describe("hasRemote", () => {
  const tracking = { kind: "tracking", ahead: 0, behind: 0 } as const

  it("is true with a remote branch", () => {
    if (TIP === null) throw new Error("fixture")
    expect(
      hasRemote({
        local: [],
        remote: [{ remote: "origin", name: branch("main"), tip: TIP }],
      })
    ).toBe(true)
  })

  it("is true with a branch tracking a remote one", () => {
    expect(
      hasRemote({
        local: [
          local({ remote: "origin", name: branch("develop"), state: tracking }),
        ],
        remote: [],
      })
    ).toBe(true)
  })

  it("is false with only local branches, tracked or not", () => {
    expect(
      hasRemote({
        local: [
          local(null),
          local({ remote: ".", name: branch("main"), state: tracking }),
        ],
        remote: [],
      })
    ).toBe(false)
  })
})
