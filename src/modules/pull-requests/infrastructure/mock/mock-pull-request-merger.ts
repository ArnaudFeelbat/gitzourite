import type { Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"

import type { PullRequestMerger } from "../../application/ports/pull-request-merger"
import type { GitHubRepository } from "../../domain/github-repository"
import type {
  AllowedMergeMethods,
  MergedPullRequest,
  MergeRefusal,
  MergeRequest,
} from "../../domain/merge"
import type { MockGitHub } from "./mock-github"

const MOCK_SETTINGS_LATENCY = 150
/** Long enough for the running state of a merge to be seen. */
const MOCK_MERGE_LATENCY = 700

/**
 * Merges on the fictional GitHub, refusing as GitHub does: a conflicting,
 * draft or unknown pull request is not mergeable, a blocked or behind one
 * is held by its branch protection, a head older than the branch's moved.
 */
export class MockPullRequestMerger implements PullRequestMerger {
  readonly #github: MockGitHub
  readonly #clock: MockClock

  constructor(github: MockGitHub, clock: MockClock) {
    this.#github = github
    this.#clock = clock
  }

  async allowedMethods(
    repository: GitHubRepository
  ): Promise<AllowedMergeMethods> {
    await this.#clock.sleep(MOCK_SETTINGS_LATENCY)
    return this.#github.repository(repository).allowed
  }

  async merge(
    repository: GitHubRepository,
    request: MergeRequest
  ): Promise<Result<MergedPullRequest, MergeRefusal>> {
    await this.#clock.sleep(MOCK_MERGE_LATENCY)
    return this.#github.merge(repository, request)
  }
}
