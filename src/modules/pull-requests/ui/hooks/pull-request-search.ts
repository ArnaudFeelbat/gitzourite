import type { RepositoryPath } from "@/modules/repositories"

import {
  parsePullRequestNumber,
  type PullRequestNumber,
} from "../../domain/pull-request"

/** Where a pull request shows, in place of the graph. */
export const PULL_REQUEST_PATH = "/pull-request"

/**
 * The open pull request in the address, beside the history's own
 * parameters, so going back to the graph finds its selection as it was.
 * The repository is written too: a tab switched to another repository
 * does not show this one's pull request.
 */
const PARAM = {
  repository: "prRepo",
  number: "pr",
  file: "prFile",
} as const

const DIGITS = /^\d+$/

/** A pull request of a repository, and the file whose diff shows, if any. */
export interface OpenPullRequest {
  readonly repository: string
  readonly number: PullRequestNumber
  readonly file: string | null
}

export function openPullRequestFromSearch(
  search: URLSearchParams
): OpenPullRequest | null {
  const repository = search.get(PARAM.repository)
  const number = search.get(PARAM.number) ?? ""
  const parsed = DIGITS.test(number)
    ? parsePullRequestNumber(Number(number))
    : null
  if (repository === null || parsed === null) {
    return null
  }
  return { repository, number: parsed, file: search.get(PARAM.file) }
}

/** Opens a pull request of `repository`, with no file open. */
export function withPullRequest(
  search: URLSearchParams,
  repository: RepositoryPath,
  number: PullRequestNumber
): URLSearchParams {
  const next = withoutPullRequest(search)
  next.set(PARAM.repository, repository)
  next.set(PARAM.number, String(number))
  return next
}

/** Opens a file of the pull request open, or closes it (null). */
export function withPullRequestFile(
  search: URLSearchParams,
  file: string | null
): URLSearchParams {
  const next = new URLSearchParams(search)
  if (file === null) {
    next.delete(PARAM.file)
  } else {
    next.set(PARAM.file, file)
  }
  return next
}

/** The address with no pull request open; the history's own parameters stay. */
export function withoutPullRequest(search: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(search)
  for (const name of Object.values(PARAM)) {
    next.delete(name)
  }
  return next
}
