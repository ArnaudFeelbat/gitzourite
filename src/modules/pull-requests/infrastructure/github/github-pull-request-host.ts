import { z } from "zod"

import type { CommitSha } from "@/modules/history"

import type { PullRequestHost } from "../../application/ports/pull-request-host"
import type { PullRequestCommit, PullRequestFile } from "../../domain/changes"
import { combineChecks, type Check } from "../../domain/checks"
import type { GitHubRepository } from "../../domain/github-repository"
import type {
  PullRequestDetail,
  PullRequestNumber,
  PullRequestSummary,
} from "../../domain/pull-request"
import type { PullRequestReviews } from "../../domain/reviews"
import {
  checkRunsDto,
  combinedStatusDto,
  pullRequestCommitDto,
  pullRequestDetailDto,
  pullRequestFileDto,
  pullRequestSummaryDto,
  requestedReviewersDto,
  reviewDto,
} from "./dto"
import {
  pullRequestPath,
  repositoryPath,
  toDomain,
  type GitHubApi,
} from "./github-api"
import {
  checkFromRunDto,
  checkFromStatusDto,
  pullRequestCommitFromDto,
  pullRequestDetailFromDto,
  pullRequestFileFromDto,
  pullRequestSummaryFromDto,
  requestedReviewersFromDto,
  reviewFromDto,
} from "./mapper"

/** Reads pull requests from the GitHub REST API. */
export class GitHubPullRequestHost implements PullRequestHost {
  readonly #api: GitHubApi

  constructor(api: GitHubApi) {
    this.#api = api
  }

  async openPullRequests(
    repository: GitHubRepository
  ): Promise<readonly PullRequestSummary[]> {
    const session = await this.#api.session()
    const pages = await session.readPages(
      `${repositoryPath(repository)}/pulls?state=open&sort=updated&direction=desc`,
      z.array(pullRequestSummaryDto)
    )
    return toDomain(pages.flat(), (dtos) => dtos.map(pullRequestSummaryFromDto))
  }

  async pullRequest(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<PullRequestDetail> {
    const session = await this.#api.session()
    const dto = await session.read(
      pullRequestPath(repository, number),
      pullRequestDetailDto
    )
    return toDomain(dto, pullRequestDetailFromDto)
  }

  async checks(
    repository: GitHubRepository,
    head: CommitSha
  ): Promise<readonly Check[]> {
    const session = await this.#api.session()
    const commit = `${repositoryPath(repository)}/commits/${head}`
    const [runPages, status] = await Promise.all([
      session.readPages(`${commit}/check-runs`, checkRunsDto),
      // The latest status of each context, at most 100 of them: plenty.
      session.read(`${commit}/status?per_page=100`, combinedStatusDto),
    ])
    return combineChecks(
      runPages.flatMap(({ check_runs }) => check_runs.map(checkFromRunDto)),
      status.statuses.map(checkFromStatusDto)
    )
  }

  async reviews(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<PullRequestReviews> {
    const session = await this.#api.session()
    const pullRequest = pullRequestPath(repository, number)
    const [reviewPages, requested] = await Promise.all([
      session.readPages(`${pullRequest}/reviews`, z.array(reviewDto)),
      session.read(`${pullRequest}/requested_reviewers`, requestedReviewersDto),
    ])
    return {
      reviews: reviewPages.flat().flatMap((dto) => reviewFromDto(dto) ?? []),
      requested: requestedReviewersFromDto(requested),
    }
  }

  async commits(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<readonly PullRequestCommit[]> {
    const session = await this.#api.session()
    const pages = await session.readPages(
      `${pullRequestPath(repository, number)}/commits`,
      z.array(pullRequestCommitDto)
    )
    return toDomain(pages.flat(), (dtos) => dtos.map(pullRequestCommitFromDto))
  }

  async files(
    repository: GitHubRepository,
    number: PullRequestNumber
  ): Promise<readonly PullRequestFile[]> {
    const session = await this.#api.session()
    const pages = await session.readPages(
      `${pullRequestPath(repository, number)}/files`,
      z.array(pullRequestFileDto)
    )
    return toDomain(pages.flat(), (dtos) => dtos.map(pullRequestFileFromDto))
  }
}
