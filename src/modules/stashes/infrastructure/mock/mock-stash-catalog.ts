import {
  parseCommitSha,
  type ChangedFile,
  type CommitSha,
  type DiffRequest,
  type FileDiff,
} from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import { committedFileOf } from "@/shared/infrastructure/mock/mock-commits"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockStash } from "@/shared/infrastructure/mock/mock-git-types"

import type { StashCatalog } from "../../application/ports/stash-catalog"
import type { Stash } from "../../domain/stash"

/** As quick as reading the reflog. */
const MOCK_LIST_LATENCY = 120
/** As quick as reading a commit's files, or one file's diff. */
const MOCK_READ_LATENCY = 150

/** A commit id the mock world made, which is always well formed. */
export function mockSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) {
    throw new Error(`The mock world made a malformed sha: ${text}`)
  }
  return sha
}

function stashOf(
  { sha, base, message, date }: MockStash,
  index: number
): Stash {
  return { index, sha: mockSha(sha), base: mockSha(base), message, date }
}

function byPath(one: ChangedFile, other: ChangedFile): number {
  return one.path < other.path ? -1 : one.path > other.path ? 1 : 0
}

/** The fictional repositories' stashes, read from the shared world. */
export class MockStashCatalog implements StashCatalog {
  readonly #world: MockGitWorld
  readonly #clock: MockClock

  constructor(world: MockGitWorld, clock: MockClock) {
    this.#world = world
    this.#clock = clock
  }

  async list(repository: RepositoryPath): Promise<readonly Stash[]> {
    await this.#clock.sleep(MOCK_LIST_LATENCY)
    return this.#world.repository(repository).stashes.map(stashOf)
  }

  async files(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<readonly ChangedFile[]> {
    await this.#clock.sleep(MOCK_READ_LATENCY)
    return this.#stash(repository, sha)
      .changes.map((change) => {
        const { status, path, oldPath, additions, deletions } =
          committedFileOf(change)
        return { status, path, oldPath, additions, deletions }
      })
      .toSorted(byPath)
  }

  async fileDiff(
    repository: RepositoryPath,
    { sha, path }: DiffRequest
  ): Promise<FileDiff> {
    await this.#clock.sleep(MOCK_READ_LATENCY)
    const change = this.#stash(repository, sha).changes.find(
      (each) => each.path === path
    )
    if (change === undefined) {
      throw new GatewayError("not-found", {
        cause: new Error(`The stash ${sha} holds no ${path}`),
      })
    }
    return change.diff
  }

  #stash(repository: RepositoryPath, sha: CommitSha): MockStash {
    const stash = this.#world.repository(repository).stash(sha)
    if (stash === undefined) {
      throw new GatewayError("not-found", {
        cause: new Error(`No stash is ${sha}`),
      })
    }
    return stash
  }
}
