import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { GitHubAccount } from "./application/ports/github-account"
import type { PullRequestHost } from "./application/ports/pull-request-host"
import type { PullRequestMerger } from "./application/ports/pull-request-merger"
import type { RepositoryOrigin } from "./application/ports/repository-origin"
import { GitHubApi } from "./infrastructure/github/github-api"
import { GitHubPullRequestHost } from "./infrastructure/github/github-pull-request-host"
import { GitHubPullRequestMerger } from "./infrastructure/github/github-pull-request-merger"
import { MockGitHub } from "./infrastructure/mock/mock-github"
import { MockGitHubAccount } from "./infrastructure/mock/mock-github-account"
import { MockPullRequestHost } from "./infrastructure/mock/mock-pull-request-host"
import { MockPullRequestMerger } from "./infrastructure/mock/mock-pull-request-merger"
import { MockRepositoryOrigin } from "./infrastructure/mock/mock-repository-origin"
import { TauriGitHubCredentials } from "./infrastructure/tauri/tauri-github-credentials"
import { TauriRepositoryOrigin } from "./infrastructure/tauri/tauri-repository-origin"

export interface PullRequestServices {
  readonly origin: RepositoryOrigin
  readonly account: GitHubAccount
  readonly host: PullRequestHost
  readonly merger: PullRequestMerger
}

export type PullRequestOverrides = Partial<PullRequestServices>

export function createPullRequestServices(
  config: AppConfig,
  overrides: PullRequestOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): PullRequestServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the pull requests' adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): PullRequestServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri": {
      // Rust finds the token; the webview calls api.github.com with it.
      const credentials = new TauriGitHubCredentials()
      const api = new GitHubApi(credentials)
      return {
        origin: new TauriRepositoryOrigin(),
        account: credentials,
        host: new GitHubPullRequestHost(api),
        merger: new GitHubPullRequestMerger(api),
      }
    }
    case "mock": {
      // One fictional github.com for the account, the reads and the merges.
      const github = new MockGitHub()
      return {
        origin: new MockRepositoryOrigin(world, clock),
        account: new MockGitHubAccount(github, clock),
        host: new MockPullRequestHost(github, clock),
        merger: new MockPullRequestMerger(github, clock),
      }
    }
    default:
      return assertNever(dataSource)
  }
}
