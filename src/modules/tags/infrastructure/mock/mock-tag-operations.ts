import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import {
  isOffline,
  offlineDetails,
} from "@/shared/infrastructure/mock/mock-network"

import type { TagOperations } from "../../application/ports/tag-operations"
import {
  TAG_REMOTE,
  type DeleteTagFailure,
  type DeleteTagRequest,
} from "../../domain/tag"

/** Long enough for the running state of a deletion to be seen. */
const MOCK_DELETION_LATENCY = 900

/** The shared world's tags, here and on `origin`. */
export class MockTagOperations implements TagOperations {
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: number

  constructor(
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_DELETION_LATENCY
  ) {
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async delete(
    path: RepositoryPath,
    request: DeleteTagRequest
  ): Promise<Result<DeleteTagRequest, DeleteTagFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const { name, place } = request
    const here = place !== "origin"
    const there = place !== "local"
    // As Rust: the local tag is checked before anything is sent, and
    // origin goes first.
    if (here && repository.tag(name) === undefined) {
      return fail({ kind: "not-found" })
    }
    if (there) {
      if (!repository.remoteNames.includes(TAG_REMOTE)) {
        return fail({ kind: "no-remote" })
      }
      if (isOffline(path)) {
        return fail({ kind: "network", details: offlineDetails(TAG_REMOTE) })
      }
      if (repository.remoteServerTag(TAG_REMOTE, name) === undefined) {
        return fail({ kind: "not-on-origin" })
      }
      repository.deleteRemoteServerTag(TAG_REMOTE, name)
    }
    if (here) {
      repository.deleteTag(name)
    }
    return succeed(request)
  }
}
