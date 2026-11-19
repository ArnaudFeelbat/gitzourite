import type { CommitSha } from "@/modules/history"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"

import type { PullRequestHost } from "../../application/ports/pull-request-host"
import type { PullRequestCommit, PullRequestFile } from "../../domain/changes"
import type { Check } from "../../domain/checks"
import type { GitHubRepository } from "../../domain/github-repository"
import type {
  PullRequestDetail,
  PullRequestNumber,
  PullRequestSummary,
} from "../../domain/pull-request"
import type { PullRequestReviews } from "../../domain/reviews"
import type { MockGitHub } from "./mock-github"

// As long as GitHub takes, each answer about as heavy as GitHub's.
const MOCK_LIST_LATENCY = 300
const MOCK_DETAIL_LATENCY = 200
const MOCK_FILES_LATENCY = 350

function summaryOf({
  number,
  title,
  author,
  source,
  target,
  draft,
  updatedAt,
  htmlUrl,
}: PullRequestDetail): PullRequestSummary {
  return { number, title, author, source, target, draft, updatedAt, htmlUrl }
}

/** Reads the fictional GitHub's pull requests. */
export class MockPullRequestHost implements PullRequestHost {
  readonly #github: MockGitHub
  readonly #clock: MockClock

  constructor(github: MockGitHub, clock: MockClock) {
    this.#github = github
    this.#clock = clock
  }

  async openPullRequests(
    repository: GitHubRepository
  ): Promise<readonly PullRequestSummary[]> {
    await this.#clock.sleep(MOCK_LIST_LATENCY)
    return this.#github
      .repository(repository)
      .pullRequests.filter(({ detail }) => detail.state === "open")
      .map(({ detail }) => summaryOf(detail))
      .sort(
        (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime()
      )
  }

  async pullRequest(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<PullRequestDetail> {
    await this.#clock.sleep(MOCK_DETAIL_LATENCY)
    return this.#github.pullRequest(repository, number).detail
  }

  async checks(
    repository: GitHubRepository,
    head: CommitSha
  ): Promise<readonly Check[]> {
    await this.#clock.sleep(MOCK_DETAIL_LATENCY)
    // A head no pull request has, one pushed since, has no check yet.
    return (
      this.#github
        .repository(repository)
        .pullRequests.find(({ detail }) => detail.headSha === head)?.checks ??
      []
    )
  }

  async reviews(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<PullRequestReviews> {
    await this.#clock.sleep(MOCK_DETAIL_LATENCY)
    const { reviews, requested } = this.#github.pullRequest(repository, number)
    return { reviews, requested }
  }

  async commits(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<readonly PullRequestCommit[]> {
    await this.#clock.sleep(MOCK_DETAIL_LATENCY)
    return this.#github.pullRequest(repository, number).commits
  }

  async files(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<readonly PullRequestFile[]> {
    await this.#clock.sleep(MOCK_FILES_LATENCY)
    return this.#github.pullRequest(repository, number).files
  }
}
