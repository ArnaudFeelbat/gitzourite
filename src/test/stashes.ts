import { parseCommitSha, type CommitSha } from "@/modules/history"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { StashOverrides } from "@/modules/stashes/composition"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockStash } from "@/shared/infrastructure/mock/mock-git-types"
import { MOCK_STASH_CONFLICT_FILE } from "@/shared/infrastructure/mock/mock-seed"

import { fictionalRepository } from "./branches"
import { giveElementsASize } from "./history"
import { instantMocks, renderApp } from "./render-app"
import { instantRepositories, known } from "./repositories"

/** A commit id a test knows is well formed. */
export function stashSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) throw new Error(`fixture: ${text}`)
  return sha
}

/** An id no stash of the fictional world has. */
export const GONE_STASH = stashSha("0".repeat(40))

/**
 * The seeded stashes of the fictional repository `name`: the one on a
 * feature branch (work put aside, with an untracked note), and the one on
 * `main`, which conflicts in `package.json`.
 */
export function seededStashes(name: string): {
  readonly feature: MockStash
  readonly main: MockStash
} {
  const { stashes } = new MockGitWorld().repository(fictionalRepository(name))
  const feature = stashes.find(({ message }) => message.startsWith("WIP on"))
  const main = stashes.find(({ changes }) =>
    changes.some(({ path }) => path === MOCK_STASH_CONFLICT_FILE)
  )
  if (feature === undefined || main === undefined) {
    throw new Error(`fixture: ${name} has no seeded stashes`)
  }
  return { feature, main }
}

/**
 * The app with `repository` open in a tab, on instant mocks sharing
 * `mocks`' world, with the stashes' adapters `overrides` replaces.
 */
export function renderWithStashes(
  repository: KnownRepository,
  overrides: StashOverrides,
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
      stashes: overrides,
    },
    mocks
  )
}
