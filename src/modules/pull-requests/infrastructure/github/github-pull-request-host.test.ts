import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import {
  FAKE_EMPTY_NAME,
  FAKE_GITHUB_TOKEN,
  FAKE_NAME,
  FAKE_OWNER,
  fakeGitHub,
  fakeSha,
  type FakeGitHubOptions,
} from "@/test/github"

import type { GitHubTokenSource } from "../../application/ports/github-token-source"
import { describePullRequestHostContract } from "../../application/ports/pull-request-host.contract"
import { parseGitHubToken } from "../../domain/credentials"
import { parseGitHubRepository } from "../../domain/github-repository"
import { parsePullRequestNumber } from "../../domain/pull-request"
import { GitHubApi } from "./github-api"
import { GitHubPullRequestHost } from "./github-pull-request-host"

function fixture<Value>(value: Value | null): Value {
  if (value === null) throw new Error("fixture")
  return value
}

const REPOSITORY = fixture(parseGitHubRepository(FAKE_OWNER, FAKE_NAME))
const EMPTY = fixture(parseGitHubRepository(FAKE_OWNER, FAKE_EMPTY_NAME))
const SIDEBAR = fixture(parsePullRequestNumber(7))
const MISSING = fixture(parsePullRequestNumber(404))
const TOKEN = fixture(parseGitHubToken(FAKE_GITHUB_TOKEN))
const HEAD = fixture(parseCommitSha(fakeSha(7)))

const signedIn: GitHubTokenSource = { token: () => Promise.resolve(TOKEN) }
const signedOut: GitHubTokenSource = { token: () => Promise.resolve(null) }

function hostOn(options: FakeGitHubOptions = {}, tokens = signedIn) {
  const github = fakeGitHub(options)
  return {
    github,
    host: new GitHubPullRequestHost(new GitHubApi(tokens, github.fetch)),
  }
}

describePullRequestHostContract(() => ({
  host: hostOn().host,
  repository: REPOSITORY,
  pullRequest: SIDEBAR,
  missing: MISSING,
  empty: EMPTY,
  signedOut: hostOn({}, signedOut).host,
}))

describe("GitHubPullRequestHost", () => {
  it("calls api.github.com with the token in its header and the API version", async () => {
    const { github, host } = hostOn()

    await host.pullRequest(REPOSITORY, SIDEBAR)

    expect(github.requests).toEqual([
      expect.objectContaining({
        method: "GET",
        target: "/repos/octo/gitzourite/pulls/7",
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${FAKE_GITHUB_TOKEN}`,
          "x-github-api-version": "2022-11-28",
        },
      }),
    ])
  })

  it("never puts the token in a URL", async () => {
    const { github, host } = hostOn()

    await host.openPullRequests(REPOSITORY)

    expect(
      github.requests.some(({ target }) => target.includes(FAKE_GITHUB_TOKEN))
    ).toBe(false)
  })

  it("reads every page of the open pull requests", async () => {
    const { github, host } = hostOn()

    const open = await host.openPullRequests(REPOSITORY)

    expect(open.map(({ number }) => number)).toEqual([7, 8, 9])
    expect(github.requests.map(({ target }) => target)).toEqual([
      "/repos/octo/gitzourite/pulls?state=open&sort=updated&direction=desc&per_page=100",
      "/repos/octo/gitzourite/pulls?state=open&sort=updated&direction=desc&per_page=100&page=2",
    ])
  })

  it("tells a fork's pull request", async () => {
    const { host } = hostOn()

    const open = await host.openPullRequests(REPOSITORY)

    expect(open.map(({ source }) => source.fromFork)).toEqual([
      false,
      false,
      true,
    ])
  })

  it("reads a pull request's detail", async () => {
    const { host } = hostOn()

    expect(await host.pullRequest(REPOSITORY, SIDEBAR)).toEqual({
      number: 7,
      title: "Add the pull request sidebar",
      author: { login: "ada", avatarUrl: "https://avatars.example/ada.png" },
      source: { branch: "feat/sidebar", fromFork: false },
      target: "main",
      draft: false,
      updatedAt: new Date("2026-03-05T10:00:00Z"),
      htmlUrl: "https://github.com/octo/gitzourite/pull/7",
      body: "Adds **it**.",
      state: "open",
      headSha: fakeSha(7),
      mergeability: "clean",
    })
  })

  it("combines check runs and commit statuses", async () => {
    const { host } = hostOn()

    expect(await host.checks(REPOSITORY, HEAD)).toEqual([
      {
        name: "build",
        state: "success",
        url: "https://github.com/octo/gitzourite/runs/1",
      },
      { name: "deploy/preview", state: "pending", url: null },
    ])
  })

  it("leaves out a review still pending", async () => {
    const { host } = hostOn()

    expect(await host.reviews(REPOSITORY, SIDEBAR)).toEqual({
      reviews: [
        {
          reviewer: "lea",
          state: "approved",
          submittedAt: new Date("2026-03-05T09:00:00Z"),
        },
      ],
      requested: [
        { kind: "user", name: "noah" },
        { kind: "team", name: "Design" },
      ],
    })
  })

  it("reads every page of the commits, with their summaries", async () => {
    const { host } = hostOn()

    const commits = await host.commits(REPOSITORY, SIDEBAR)

    expect(commits.map(({ summary }) => summary)).toEqual([
      "Step 1",
      "Step 2",
      "Step 3",
    ])
  })

  it("reads the files with their diffs, a binary one included", async () => {
    const { host } = hostOn()

    const files = await host.files(REPOSITORY, SIDEBAR)

    expect(files.map(({ path, diff }) => [path, diff.kind])).toEqual([
      ["src/sidebar.tsx", "text"],
      ["public/logo.png", "binary"],
    ])
  })

  it("answers unauthorized for a token GitHub refuses", async () => {
    const wrong = fixture(parseGitHubToken("ghp_wrong"))
    const { host } = hostOn({}, { token: () => Promise.resolve(wrong) })

    await expect(host.openPullRequests(REPOSITORY)).rejects.toMatchObject({
      kind: "unauthorized",
      details: "Bad credentials",
    })
  })

  it("answers rate-limited once the quota is spent", async () => {
    const { host } = hostOn({
      overrides: {
        "/pulls?": () =>
          new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
            status: 403,
            headers: { "x-ratelimit-remaining": "0" },
          }),
      },
    })

    await expect(host.openPullRequests(REPOSITORY)).rejects.toMatchObject({
      kind: "rate-limited",
    })
  })

  it("throws invalid-response for a malformed payload", async () => {
    const { host } = hostOn({
      overrides: {
        "/pulls/7": () => new Response(JSON.stringify({ number: "seven" })),
      },
    })

    await expect(host.pullRequest(REPOSITORY, SIDEBAR)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })

  it("throws invalid-response for a patch that is not a unified diff", async () => {
    const { host } = hostOn({
      overrides: {
        "/pulls/7/files": () =>
          new Response(
            JSON.stringify([
              {
                filename: "a.txt",
                status: "modified",
                additions: 1,
                deletions: 0,
                patch: "garbage",
              },
            ])
          ),
      },
    })

    await expect(host.files(REPOSITORY, SIDEBAR)).rejects.toMatchObject({
      kind: "invalid-response",
    })
  })
})
