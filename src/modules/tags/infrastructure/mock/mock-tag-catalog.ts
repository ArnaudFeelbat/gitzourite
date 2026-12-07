import { parseCommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockTag } from "@/shared/infrastructure/mock/mock-git-types"

import type { TagCatalog } from "../../application/ports/tag-catalog"
import { parseTagName, type Tag } from "../../domain/tag"

/** As quick as reading the refs. */
const MOCK_CATALOG_LATENCY = 120

/** A world's tag, which git accepted when the world was seeded. */
function tagOf({ name, target }: MockTag): Tag {
  const parsedName = parseTagName(name)
  const parsedTarget = parseCommitSha(target)
  if (parsedName === null || parsedTarget === null) {
    throw new Error(`The mock world holds a malformed tag: ${name}`)
  }
  return { name: parsedName, target: parsedTarget }
}

/** The fictional repositories' tags, read from the shared world. */
export class MockTagCatalog implements TagCatalog {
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

  async list(repository: RepositoryPath): Promise<readonly Tag[]> {
    await this.#clock.sleep(this.#latency)
    return this.#world.repository(repository).tags.map(tagOf)
  }
}
