import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"

import { describePullRequestHostContract } from "../../application/ports/pull-request-host.contract"
import { parseGitHubRepository } from "../../domain/github-repository"
import { parsePullRequestNumber } from "../../domain/pull-request"
import { MockGitHub } from "./mock-github"
import { MockPullRequestHost } from "./mock-pull-request-host"

function fixture<Value>(value: Value | null): Value {
  if (value === null) throw new Error("fixture")
  return value
}

const NOMINAL = fixture(parseGitHubRepository("vous", "gitzourite"))
const EMPTY = fixture(parseGitHubRepository("vous", "atelier"))
const FAILING = fixture(parseGitHubRepository("vous", "lanterne"))
const SIDEBAR = fixture(parsePullRequestNumber(48))

function host(github = new MockGitHub()): MockPullRequestHost {
  return new MockPullRequestHost(github, instantClock)
}

describePullRequestHostContract(() => ({
  host: host(),
  repository: NOMINAL,
  pullRequest: SIDEBAR,
  missing: fixture(parsePullRequestNumber(4040)),
  empty: EMPTY,
  signedOut: host(new MockGitHub({ keychain: false })),
}))

describe("MockPullRequestHost", () => {
  it("shows every mergeability in the nominal repository", async () => {
    const github = new MockGitHub()
    const open = await host(github).openPullRequests(NOMINAL)

    const mergeabilities = await Promise.all(
      open.map(
        async ({ number }) =>
          (await host(github).pullRequest(NOMINAL, number)).mergeability
      )
    )

    expect(new Set(mergeabilities)).toEqual(
      new Set([
        "clean",
        "unstable",
        "draft",
        "blocked",
        "behind",
        "conflicting",
        "checking",
      ])
    )
  })

  it("shows a pull request from a fork", async () => {
    const open = await host().openPullRequests(NOMINAL)

    expect(open.some(({ source }) => source.fromFork)).toBe(true)
  })

  it("answers unavailable for the failing repository", async () => {
    await expect(host().openPullRequests(FAILING)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "unavailable",
    })
  })

  it("has no check for a head no pull request has", async () => {
    const { headSha } = await host().pullRequest(NOMINAL, SIDEBAR)
    const other = await host().pullRequest(
      NOMINAL,
      fixture(parsePullRequestNumber(40))
    )

    expect(headSha).not.toBe(other.headSha)
    expect(
      await host().checks(
        fixture(parseGitHubRepository("vous", "canopee")),
        headSha
      )
    ).toEqual([])
  })
})
