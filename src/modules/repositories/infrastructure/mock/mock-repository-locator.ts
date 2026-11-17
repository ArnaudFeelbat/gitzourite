import { fail, succeed, type Result } from "@/shared/domain"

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
import type { Repository } from "../../domain/repository"
import type { MockClock, MockMachine } from "./mock-machine"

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

/** Repositories of the fictional machine; clones join them. */
export class MockRepositoryLocator implements RepositoryLocator {
  readonly #machine: MockMachine
  readonly #clock: MockClock
  readonly #latency: MockLatency

  constructor(machine: MockMachine, clock: MockClock, latency = MOCK_LATENCY) {
    this.#machine = machine
    this.#clock = clock
    this.#latency = latency
  }

  async inspect(folder: FolderPath): Promise<Result<Repository, OpenFailure>> {
    await this.#clock.sleep(this.#latency.inspect)
    const repository = this.#machine.repositoryHolding(folder)
    return repository === null
      ? fail({ kind: "not-a-repository" })
      : succeed(repository)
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
    const clone: Repository = {
      path,
      name: folderNameOf(path),
      head: { kind: "branch", name: "main" },
    }
    this.#machine.add(clone)
    return succeed(clone)
  }
}
