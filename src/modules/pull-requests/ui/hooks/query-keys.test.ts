import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"

import { parsePullRequestNumber } from "../../domain/pull-request"
import { pullRequestsKeys } from "./query-keys"

const { gitzourite, canopee } = MOCK_REPOSITORIES

function startsWith(
  key: readonly unknown[],
  prefix: readonly unknown[]
): boolean {
  return prefix.every((part, index) => key[index] === part)
}

describe("pullRequestsKeys", () => {
  it("files every read of a repository under it, so Refresh reaches them", () => {
    const number = parsePullRequestNumber(48)
    if (number === null) throw new Error("fixture")
    const repository = pullRequestsKeys.repository(gitzourite.path)

    for (const key of [
      pullRequestsKeys.origin(gitzourite.path),
      pullRequestsKeys.open(gitzourite.path),
      pullRequestsKeys.mergeMethods(gitzourite.path),
      pullRequestsKeys.detail(gitzourite.path, number),
      pullRequestsKeys.checks(gitzourite.path, number, null),
      pullRequestsKeys.reviews(gitzourite.path, number),
      pullRequestsKeys.commits(gitzourite.path, number),
      pullRequestsKeys.files(gitzourite.path, number),
    ]) {
      expect(startsWith(key, repository)).toBe(true)
      expect(startsWith(key, pullRequestsKeys.repository(canopee.path))).toBe(
        false
      )
    }
  })

  it("keeps whether the app can call GitHub apart from any repository", () => {
    expect(
      startsWith(
        pullRequestsKeys.signIn(),
        pullRequestsKeys.repository(gitzourite.path)
      )
    ).toBe(false)
  })
})
