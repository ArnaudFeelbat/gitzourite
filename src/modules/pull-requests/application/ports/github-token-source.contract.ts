import { describe, expect, it } from "vitest"

import type { GitHubToken } from "../../domain/credentials"
import type { GitHubTokenSource } from "./github-token-source"

export interface GitHubTokenSourceFixture {
  /** A source that holds `token`. */
  readonly signedIn: GitHubTokenSource
  readonly token: GitHubToken
  /** A source with no token. */
  readonly signedOut: GitHubTokenSource
}

/** What every GitHubTokenSource must do, wherever the token is kept. */
export function describeGitHubTokenSourceContract(
  createFixture: () => GitHubTokenSourceFixture
): void {
  describe("GitHubTokenSource contract", () => {
    it("gives the token it holds", async () => {
      const { signedIn, token } = createFixture()

      expect(await signedIn.token()).toBe(token)
    })

    it("gives none when it holds none", async () => {
      const { signedOut } = createFixture()

      expect(await signedOut.token()).toBeNull()
    })
  })
}
