import { describe, expect, it } from "vitest"

import type { GitHubRepository } from "../../domain/github-repository"
import type { PullRequestNumber } from "../../domain/pull-request"
import type { PullRequestHost } from "./pull-request-host"

export interface PullRequestHostFixture {
  /** Signed in. */
  readonly host: PullRequestHost
  /** A repository with open pull requests. */
  readonly repository: GitHubRepository
  /**
   * One of them, with checks on its head, a review, a reviewer still asked,
   * commits and changed files.
   */
  readonly pullRequest: PullRequestNumber
  /** A number no pull request of the repository has. */
  readonly missing: PullRequestNumber
  /** A repository without an open pull request. */
  readonly empty: GitHubRepository
  /** The same host, with no token. */
  readonly signedOut: PullRequestHost
}

/** What every PullRequestHost must do, whatever answers behind it. */
export function describePullRequestHostContract(
  createFixture: () => PullRequestHostFixture
): void {
  describe("PullRequestHost contract", () => {
    it("lists the open pull requests, most recently updated first", async () => {
      const { host, repository, pullRequest } = createFixture()

      const open = await host.openPullRequests(repository)

      expect(open.map(({ number }) => number)).toContain(pullRequest)
      const updates = open.map(({ updatedAt }) => updatedAt.getTime())
      expect(updates).toEqual([...updates].sort((left, right) => right - left))
    })

    it("lists none for a repository without one", async () => {
      const { host, empty } = createFixture()

      expect(await host.openPullRequests(empty)).toEqual([])
    })

    it("reads a pull request", async () => {
      const { host, repository, pullRequest } = createFixture()

      expect(await host.pullRequest(repository, pullRequest)).toMatchObject({
        number: pullRequest,
        state: "open",
      })
    })

    it("answers not-found for a pull request that does not exist", async () => {
      const { host, repository, missing } = createFixture()

      await expect(host.pullRequest(repository, missing)).rejects.toMatchObject(
        { name: "GatewayError", kind: "not-found" }
      )
    })

    it("reads the checks of its head", async () => {
      const { host, repository, pullRequest } = createFixture()
      const { headSha } = await host.pullRequest(repository, pullRequest)

      expect((await host.checks(repository, headSha)).length).toBeGreaterThan(0)
    })

    it("reads its reviews and the reviewers still asked", async () => {
      const { host, repository, pullRequest } = createFixture()

      const { reviews, requested } = await host.reviews(repository, pullRequest)

      expect(reviews.length).toBeGreaterThan(0)
      expect(requested.length).toBeGreaterThan(0)
    })

    it("reads its commits, oldest first", async () => {
      const { host, repository, pullRequest } = createFixture()

      const commits = await host.commits(repository, pullRequest)

      expect(commits.length).toBeGreaterThan(0)
      const dates = commits.map(({ date }) => date.getTime())
      expect(dates).toEqual([...dates].sort((left, right) => left - right))
    })

    it("reads the files it changes, with their diffs", async () => {
      const { host, repository, pullRequest } = createFixture()

      const files = await host.files(repository, pullRequest)

      expect(files.length).toBeGreaterThan(0)
      expect(files[0]?.diff.kind).toMatch(/^(text|binary)$/)
    })

    it("answers unauthorized without a token", async () => {
      const { signedOut, repository } = createFixture()

      await expect(
        signedOut.openPullRequests(repository)
      ).rejects.toMatchObject({ name: "GatewayError", kind: "unauthorized" })
    })
  })
}
