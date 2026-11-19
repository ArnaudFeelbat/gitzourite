import type { PullRequestOverrides } from "@/modules/pull-requests/composition"
import { parseGitHubRepository } from "@/modules/pull-requests/domain/github-repository"
import type { RepositoryOrigin } from "@/modules/pull-requests/application/ports/repository-origin"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"

import { giveElementsASize } from "./history"
import { instantMocks, renderApp } from "./render-app"
import { instantRepositories, known } from "./repositories"

interface RenderPullRequestsOptions {
  /** Where the app starts; the graph by default. */
  readonly path?: string
  readonly pullRequests?: PullRequestOverrides
  readonly mocks?: MockEnvironment
}

/**
 * The app with `repository` open in a tab, on instant mocks: the pull
 * requests' mocks unless `pullRequests` replaces some.
 */
export function renderWithPullRequests(
  repository: KnownRepository,
  {
    path = "/",
    pullRequests = {},
    mocks = instantMocks(),
  }: RenderPullRequestsOptions = {}
): void {
  giveElementsASize()
  renderApp(
    path,
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(repository)],
          activePath: repository.path,
          recents: [],
        },
      }),
      pullRequests,
    },
    mocks
  )
}

/** An origin that names the GitHub repository `owner/name`, whatever is open. */
export function originOnGitHub(owner: string, name: string): RepositoryOrigin {
  const repository = parseGitHubRepository(owner, name)
  if (repository === null) throw new Error("fixture")
  return {
    originOf: () => Promise.resolve({ kind: "github", repository }),
  }
}

/** An origin on another host than github.com, whatever is open. */
export const ORIGIN_ELSEWHERE: RepositoryOrigin = {
  originOf: () => Promise.resolve({ kind: "other-host" }),
}

/** The address that shows pull request `number` of the repository at `path`. */
export function pullRequestAddress(
  path: string,
  number: number,
  file?: string
): string {
  const search = new URLSearchParams({ prRepo: path, pr: String(number) })
  if (file !== undefined) {
    search.set("prFile", file)
  }
  return `/pull-request?${search.toString()}`
}
