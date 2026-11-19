import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { GitHubRepository } from "../../domain/github-repository"
import type { RepositoryOrigin } from "./repository-origin"

export interface RepositoryOriginFixture {
  readonly origin: RepositoryOrigin
  /** A repository cloned from github.com, and that GitHub repository. */
  readonly onGitHub: {
    readonly repository: RepositoryPath
    readonly gitHub: GitHubRepository
  }
  /** A repository with no `origin` remote. */
  readonly withoutOrigin: RepositoryPath
}

/** What every RepositoryOrigin must do, whatever reads git's remotes. */
export function describeRepositoryOriginContract(
  createFixture: () => RepositoryOriginFixture
): void {
  describe("RepositoryOrigin contract", () => {
    it("names the GitHub repository origin points to", async () => {
      const { origin, onGitHub } = createFixture()

      expect(await origin.originOf(onGitHub.repository)).toEqual({
        kind: "github",
        repository: onGitHub.gitHub,
      })
    })

    it("says when there is no origin", async () => {
      const { origin, withoutOrigin } = createFixture()

      expect(await origin.originOf(withoutOrigin)).toEqual({
        kind: "no-origin",
      })
    })
  })
}
