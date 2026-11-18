import type { RepositoryPath } from "@/modules/repositories"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import type { BranchCatalog } from "../../application/ports/branch-catalog"
import type { BranchList } from "../../domain/branch"
import { branchListOf } from "./mock-branches"

/** As quick as reading the refs. */
export const MOCK_CATALOG_LATENCY = 120

/** The fictional repositories' branches, read from the shared world. */
export class MockBranchCatalog implements BranchCatalog {
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: number

  constructor(
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_CATALOG_LATENCY
  ) {
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async list(repository: RepositoryPath): Promise<BranchList> {
    await this.#clock.sleep(this.#latency)
    return branchListOf(this.#world.repository(repository))
  }
}
