import { describe, expect, it } from "vitest"

import { GatewayError } from "@/shared/application"

import { parseBranchName } from "@/modules/branches"

import type { GitHubSignIn } from "../../domain/credentials"
import {
  parseGitHubRepository,
  type RemoteOrigin,
} from "../../domain/github-repository"
import {
  parsePullRequestNumber,
  type PullRequestSummary,
} from "../../domain/pull-request"
import { gitHubOf, listingOf, type Answer } from "./pull-request-listing"

function fixture<Value>(value: Value | null): Value {
  if (value === null) throw new Error("fixture")
  return value
}

const GITHUB = fixture(parseGitHubRepository("vous", "gitzourite"))
const ON_GITHUB: Answer<RemoteOrigin> = {
  status: "success",
  data: { kind: "github", repository: GITHUB },
}
const SIGNED_IN: Answer<GitHubSignIn> = {
  status: "success",
  data: { kind: "signed-in", source: "gh" },
}
const PENDING = { status: "pending" } as const
const SUMMARY: PullRequestSummary = {
  number: fixture(parsePullRequestNumber(48)),
  title: "Show pull requests",
  author: null,
  source: { branch: fixture(parseBranchName("feat/pr")), fromFork: false },
  target: fixture(parseBranchName("develop")),
  draft: false,
  updatedAt: new Date(0),
  htmlUrl: "https://github.com/vous/gitzourite/pull/48",
}

function failed(kind: GatewayError["kind"]) {
  return { status: "error", error: new GatewayError(kind) } as const
}

describe("listingOf", () => {
  it("reads while origin is unknown", () => {
    expect(listingOf(PENDING, PENDING, PENDING)).toEqual({ kind: "reading" })
  })

  it("says when origin could not be read", () => {
    expect(listingOf(failed("failed"), PENDING, PENDING)).toMatchObject({
      kind: "origin-failed",
      error: { kind: "failed" },
    })
  })

  it.each(["no-origin", "other-host"] as const)(
    "says %s without asking GitHub",
    (kind) => {
      expect(
        listingOf({ status: "success", data: { kind } }, PENDING, PENDING)
      ).toEqual({ kind })
    }
  )

  it("says when the app holds no token", () => {
    expect(
      listingOf(
        ON_GITHUB,
        { status: "success", data: { kind: "signed-out" } },
        PENDING
      )
    ).toEqual({ kind: "signed-out" })
  })

  it("reports a token store or GitHub failing", () => {
    expect(listingOf(ON_GITHUB, failed("unavailable"), PENDING)).toMatchObject({
      kind: "failed",
      error: { kind: "unavailable" },
    })
    expect(
      listingOf(ON_GITHUB, SIGNED_IN, failed("rate-limited"))
    ).toMatchObject({ kind: "failed", error: { kind: "rate-limited" } })
  })

  it("reads until the list arrives, then lists it", () => {
    expect(listingOf(ON_GITHUB, SIGNED_IN, PENDING)).toEqual({
      kind: "reading",
    })
    expect(
      listingOf(ON_GITHUB, SIGNED_IN, { status: "success", data: [SUMMARY] })
    ).toEqual({ kind: "listed", gitHub: GITHUB, pullRequests: [SUMMARY] })
  })
})

describe("gitHubOf", () => {
  it("is the GitHub repository origin names, or null", () => {
    expect(gitHubOf({ kind: "github", repository: GITHUB })).toBe(GITHUB)
    expect(gitHubOf({ kind: "no-origin" })).toBeNull()
    expect(gitHubOf(undefined)).toBeNull()
  })
})
