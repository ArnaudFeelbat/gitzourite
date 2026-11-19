import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"

import { describeGitHubAccountContract } from "../../application/ports/github-account.contract"
import { MockGitHub } from "./mock-github"
import { MockGitHubAccount } from "./mock-github-account"

describeGitHubAccountContract(() => ({
  signedOut: new MockGitHubAccount(
    new MockGitHub({ keychain: false }),
    instantClock
  ),
  throughGh: new MockGitHubAccount(
    new MockGitHub({ gh: true, keychain: false }),
    instantClock
  ),
}))

describe("MockGitHubAccount", () => {
  it("starts signed in with a pasted token, so forgetting it can be tried", async () => {
    expect(
      await new MockGitHubAccount(new MockGitHub(), instantClock).signIn()
    ).toEqual({ kind: "signed-in", source: "keychain" })
  })
})
