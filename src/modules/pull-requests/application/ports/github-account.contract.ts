import { describe, expect, it } from "vitest"

import type { GitHubAccount } from "./github-account"

export interface GitHubAccountFixture {
  /** With no token: neither `gh` logged in nor one pasted. */
  readonly signedOut: GitHubAccount
  /** Signed in through the `gh` CLI. */
  readonly throughGh: GitHubAccount
}

const PASTED = "ghp_pastedToken123"

/** What every GitHubAccount must do, wherever the token is kept. */
export function describeGitHubAccountContract(
  createFixture: () => GitHubAccountFixture
): void {
  describe("GitHubAccount contract", () => {
    it("says when there is no token", async () => {
      const { signedOut } = createFixture()

      expect(await signedOut.signIn()).toEqual({ kind: "signed-out" })
    })

    it("signs in with a pasted token", async () => {
      const { signedOut } = createFixture()

      expect(await signedOut.save(`  ${PASTED}\n`)).toEqual({
        ok: true,
        value: null,
      })
      expect(await signedOut.signIn()).toEqual({
        kind: "signed-in",
        source: "keychain",
      })
    })

    it("refuses a token holding spaces, keeping none", async () => {
      const { signedOut } = createFixture()

      expect(await signedOut.save("ghp_abc def")).toMatchObject({
        ok: false,
        error: { kind: "invalid-token" },
      })
      expect(await signedOut.signIn()).toEqual({ kind: "signed-out" })
    })

    it("forgets the pasted token", async () => {
      const { signedOut } = createFixture()
      await signedOut.save(PASTED)

      await signedOut.forget()

      expect(await signedOut.signIn()).toEqual({ kind: "signed-out" })
    })

    it("prefers gh's login to a pasted token, and keeps it on forget", async () => {
      const { throughGh } = createFixture()
      await throughGh.save(PASTED)

      expect(await throughGh.signIn()).toEqual({
        kind: "signed-in",
        source: "gh",
      })
      await throughGh.forget()
      expect(await throughGh.signIn()).toEqual({
        kind: "signed-in",
        source: "gh",
      })
    })
  })
}
