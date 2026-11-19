import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"

import type { GitHubAccount } from "../../application/ports/github-account"
import {
  parseGitHubToken,
  type GitHubSignIn,
  type TokenRefusal,
} from "../../domain/credentials"
import type { MockGitHub } from "./mock-github"

/** As quick as asking `gh` or the Keychain. */
const MOCK_ACCOUNT_LATENCY = 80

/** Signs in to the fictional GitHub; any well-formed token is accepted. */
export class MockGitHubAccount implements GitHubAccount {
  readonly #github: MockGitHub
  readonly #clock: MockClock

  constructor(github: MockGitHub, clock: MockClock) {
    this.#github = github
    this.#clock = clock
  }

  async signIn(): Promise<GitHubSignIn> {
    await this.#clock.sleep(MOCK_ACCOUNT_LATENCY)
    return this.#github.signIn
  }

  async save(token: string): Promise<Result<null, TokenRefusal>> {
    await this.#clock.sleep(MOCK_ACCOUNT_LATENCY)
    if (parseGitHubToken(token) === null) {
      return fail({
        kind: "invalid-token",
        details:
          "the GitHub token is empty, or holds spaces or control characters",
      })
    }
    this.#github.keepToken()
    return succeed(null)
  }

  async forget(): Promise<void> {
    await this.#clock.sleep(MOCK_ACCOUNT_LATENCY)
    this.#github.forgetToken()
  }
}
