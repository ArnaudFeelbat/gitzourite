import {
  parseBranchName,
  type BranchName,
} from "@/modules/branches/domain/branch-name"
import type { RepositoryPath } from "@/modules/repositories"
import { parseRepositoryPath } from "@/modules/repositories/domain/path"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"

import { giveElementsASize } from "./history"
import { instantMocks, renderApp } from "./render-app"
import { instantRepositories, known } from "./repositories"

/** A branch name a test knows is valid. */
export function branch(text: string): BranchName {
  const name = parseBranchName(text)
  if (name === null) throw new Error(`fixture: ${text}`)
  return name
}

/** A fictional repository of the mocks' machine, by name. */
export function fictionalRepository(name: string): RepositoryPath {
  const path = parseRepositoryPath(`/Users/vous/Projets/${name}`)
  if (path === null) throw new Error("fixture")
  return path
}

/**
 * The app with `repository` open in a tab, on instant mocks sharing
 * `mocks`' world, so a test can set the world up first.
 */
export function renderWithRepository(
  repository: KnownRepository,
  mocks: MockEnvironment = instantMocks()
): void {
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(repository)],
          activePath: repository.path,
          recents: [],
        },
      }),
    },
    mocks
  )
}
