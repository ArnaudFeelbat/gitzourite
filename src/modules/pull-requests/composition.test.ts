import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { createMockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { fictionalRepository } from "@/test/branches"

import { createPullRequestServices } from "./composition"
import { GitHubPullRequestHost } from "./infrastructure/github/github-pull-request-host"
import { GitHubPullRequestMerger } from "./infrastructure/github/github-pull-request-merger"
import { MockGitHub } from "./infrastructure/mock/mock-github"
import { MockGitHubAccount } from "./infrastructure/mock/mock-github-account"
import { MockPullRequestHost } from "./infrastructure/mock/mock-pull-request-host"
import { MockPullRequestMerger } from "./infrastructure/mock/mock-pull-request-merger"
import { MockRepositoryOrigin } from "./infrastructure/mock/mock-repository-origin"
import { MockWebPages } from "./infrastructure/mock/mock-web-pages"
import { TauriGitHubCredentials } from "./infrastructure/tauri/tauri-github-credentials"
import { TauriRepositoryOrigin } from "./infrastructure/tauri/tauri-repository-origin"
import { TauriWebPages } from "./infrastructure/tauri/tauri-web-pages"

describe("createPullRequestServices", () => {
  it("reads git through Tauri and pull requests from GitHub inside the window", () => {
    const services = createPullRequestServices({ dataSource: "tauri" })

    expect(services.origin).toBeInstanceOf(TauriRepositoryOrigin)
    expect(services.account).toBeInstanceOf(TauriGitHubCredentials)
    expect(services.host).toBeInstanceOf(GitHubPullRequestHost)
    expect(services.merger).toBeInstanceOf(GitHubPullRequestMerger)
    expect(services.webPages).toBeInstanceOf(TauriWebPages)
  })

  it("works on the fictional world and GitHub on the mocks", () => {
    const services = createPullRequestServices({ dataSource: "mock" })

    expect(services.origin).toBeInstanceOf(MockRepositoryOrigin)
    expect(services.account).toBeInstanceOf(MockGitHubAccount)
    expect(services.host).toBeInstanceOf(MockPullRequestHost)
    expect(services.merger).toBeInstanceOf(MockPullRequestMerger)
    expect(services.webPages).toBeInstanceOf(MockWebPages)
  })

  it("shares one fictional GitHub between the account and the reads", async () => {
    const { origin, account, host } = createPullRequestServices(
      { dataSource: "mock" },
      {},
      createMockEnvironment(instantClock)
    )
    const remote = await origin.originOf(fictionalRepository("gitzourite"))
    if (remote.kind !== "github") throw new Error("fixture")

    await account.forget()

    await expect(
      host.openPullRequests(remote.repository)
    ).rejects.toMatchObject({ kind: "unauthorized" })
  })

  it("lets a test replace an adapter", () => {
    const host = new MockPullRequestHost(new MockGitHub(), instantClock)

    expect(
      createPullRequestServices({ dataSource: "mock" }, { host }).host
    ).toBe(host)
  })
})
