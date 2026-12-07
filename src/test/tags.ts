import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { TagOverrides } from "@/modules/tags/composition"
import { parseTagName, type TagName } from "@/modules/tags/domain/tag"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"

import { giveElementsASize } from "./history"
import { instantMocks, renderApp } from "./render-app"
import { instantRepositories, known } from "./repositories"

/** A tag name a test knows is valid. */
export function tag(text: string): TagName {
  const name = parseTagName(text)
  if (name === null) throw new Error(`fixture: ${text}`)
  return name
}

/**
 * The app with `repository` open in a tab, on instant mocks sharing
 * `mocks`' world, with the tags' adapters `overrides` replaces.
 */
export function renderWithTags(
  repository: KnownRepository,
  overrides: TagOverrides,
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
      tags: overrides,
    },
    mocks
  )
}
