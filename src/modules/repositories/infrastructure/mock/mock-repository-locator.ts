import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"

import type {
  CloneFailure,
  CloneRequest,
  OpenFailure,
  RepositoryLocator,
} from "../../application/ports/repository-locator"
import {
  folderNameOf,
  parseRepositoryPath,
  type FolderPath,
} from "../../domain/path"
import type { Head, KnownRepository, Repository } from "../../domain/repository"
import type { MockMachine } from "./mock-machine"

export interface MockLatency {
  readonly inspect: number
  readonly clone: number
}

/** Long enough for the running state of a clone to be seen. */
export const MOCK_LATENCY: MockLatency = { inspect: 150, clone: 1500 }

/**
 * A clone fails as git would when its URL holds one of these words, so each
 * failure can be tried in `pnpm dev`; any other URL clones.
 */
const CLONE_FAILURES: readonly {
  readonly word: string
  readonly failure: (url: string) => CloneFailure
}[] = [
  {
    word: "prive",
    failure: (url) => ({
      kind: "auth-failed",
      details: `remote: Invalid username or token.\nfatal: Authentication failed for '${url}'`,
    }),
  },
  {
    word: "introuvable",
    failure: (url) => ({
      kind: "network",
      details: `fatal: unable to access '${url}': Could not resolve host`,
    }),
  },
  {
    word: "inexistant",
    failure: (url) => ({
      kind: "invalid-url",
      details: `remote: Repository not found.\nfatal: repository '${url}' not found`,
    }),
  },
]

/**
 * Repositories of the fictional machine, with the HEAD the shared world
 * gives them; clones join them.
 */
export class MockRepositoryLocator implements RepositoryLocator {
  readonly #machine: MockMachine
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: MockLatency

  constructor(
    machine: MockMachine,
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_LATENCY
  ) {
    this.#machine = machine
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async inspect(folder: FolderPath): Promise<Result<Repository, OpenFailure>> {
    await this.#clock.sleep(this.#latency.inspect)
    const repository = this.#machine.repositoryHolding(folder)
    return repository === null
      ? fail({ kind: "not-a-repository" })
      : succeed(this.#described(repository))
  }

  async clone({
    url,
    destination,
  }: CloneRequest): Promise<Result<Repository, CloneFailure>> {
    await this.#clock.sleep(this.#latency.clone)
    if (this.#machine.isOccupied(destination)) {
      return fail({ kind: "destination-exists", details: null })
    }
    const failing = CLONE_FAILURES.find(({ word }) => url.includes(word))
    if (failing !== undefined) {
      return fail(failing.failure(url))
    }
    const path = parseRepositoryPath(destination)
    if (path === null) {
      throw new Error("A destination folder is always absolute")
    }
    const clone: KnownRepository = { path, name: folderNameOf(path) }
    this.#machine.add(clone)
    return succeed(this.#described(clone))
  }

  #described(repository: KnownRepository): Repository {
    return {
      ...repository,
      head: headOf(this.#world.repository(repository.path)),
    }
  }
}

function headOf(repository: MockGitRepository): Head {
  const { head } = repository
  switch (head.kind) {
    case "branch":
      // A branch with no commit yet is unborn, as git says.
      return repository.headSha === null
        ? { kind: "unborn", branch: head.name }
        : head
    case "detached":
    case "unborn":
      return head
    default:
      return assertNever(head)
  }
}
