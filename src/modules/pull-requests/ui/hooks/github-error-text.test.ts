import { describe, expect, it } from "vitest"

import { GATEWAY_ERROR_KINDS } from "@/shared/application"

import { gitHubErrorKey } from "./github-error-text"

describe("gitHubErrorKey", () => {
  it.each([
    ["unavailable", "gitHubError.unavailable"],
    ["not-found", "gitHubError.notFound"],
    ["unauthorized", "gitHubError.unauthorized"],
    ["rate-limited", "gitHubError.rateLimited"],
    ["invalid-response", "gitHubError.invalidResponse"],
  ] as const)("speaks of GitHub when it is %s", (kind, key) => {
    expect(gitHubErrorKey(kind)).toBe(key)
  })

  it("leaves git's and the app's failures to the shared sentences", () => {
    const shared = GATEWAY_ERROR_KINDS.filter(
      (kind) => gitHubErrorKey(kind) === null
    )

    expect(shared).toEqual(["conflict", "rejected", "git-missing", "failed"])
  })
})
