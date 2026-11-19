import { describe, expect, it } from "vitest"

import { parseGitHubRepository } from "../../domain/github-repository"
import {
  parsePullRequestNumber,
  type PullRequestDetail,
} from "../../domain/pull-request"
import { MockGitHub } from "../../infrastructure/mock/mock-github"
import {
  CHECKING_POLL_INTERVAL,
  mergeabilityPollInterval,
} from "./mergeability-poll"

function fixture<Value>(value: Value | null): Value {
  if (value === null) throw new Error("fixture")
  return value
}

const SEEDED = new MockGitHub().pullRequest(
  fixture(parseGitHubRepository("vous", "gitzourite")),
  fixture(parsePullRequestNumber(48))
).detail

function detail(
  state: PullRequestDetail["state"],
  mergeability: PullRequestDetail["mergeability"]
): PullRequestDetail {
  return { ...SEEDED, state, mergeability }
}

describe("mergeabilityPollInterval", () => {
  it("asks again while GitHub checks an open pull request", () => {
    expect(mergeabilityPollInterval(detail("open", "checking"))).toBe(
      CHECKING_POLL_INTERVAL
    )
  })

  it.each([
    ["open", "clean"],
    ["open", "conflicting"],
    ["merged", "checking"],
  ] as const)("stops for a %s, %s pull request", (state, mergeability) => {
    expect(mergeabilityPollInterval(detail(state, mergeability))).toBe(false)
  })

  it("waits for the first answer", () => {
    expect(mergeabilityPollInterval(undefined)).toBe(false)
  })
})
