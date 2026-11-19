import type { RepositoryPath } from "@/modules/repositories"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { repositoryNameOf } from "@/shared/infrastructure/mock/mock-seed"

import type { RepositoryOrigin } from "../../application/ports/repository-origin"
import {
  remoteOriginOf,
  type RemoteOrigin,
} from "../../domain/github-repository"
import { MOCK_GITHUB_OWNER } from "./mock-pull-request-seed"

const ORIGIN = "origin"
/** As quick as `git remote get-url`. */
const MOCK_ORIGIN_LATENCY = 40

/**
 * Reads `origin` in the shared world: every fictional repository with a
 * remote was cloned over SSH from `github.com:vous/<name>`; `brouillon`
 * and `atelier` have none.
 */
export class MockRepositoryOrigin implements RepositoryOrigin {
  readonly #world: MockGitWorld
  readonly #clock: MockClock

  constructor(world: MockGitWorld, clock: MockClock) {
    this.#world = world
    this.#clock = clock
  }

  async originOf(repository: RepositoryPath): Promise<RemoteOrigin> {
    await this.#clock.sleep(MOCK_ORIGIN_LATENCY)
    const hasOrigin = this.#world
      .repository(repository)
      .remoteNames.includes(ORIGIN)
    return remoteOriginOf(
      hasOrigin
        ? `git@github.com:${MOCK_GITHUB_OWNER}/${repositoryNameOf(repository)}.git`
        : null
    )
  }
}
