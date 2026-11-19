import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import type { Reverter } from "../../application/ports/reverter"
import type { IntegrationOutcome, RevertFailure } from "../../domain/outcome"
import {
  applyRevert,
  existingCommit,
  requireClean,
  requireHead,
  requireIdle,
} from "./mock-integration"

/** Long enough for the running state of a revert to be seen. */
const MOCK_REVERT_LATENCY = 400

/**
 * Reverts in the shared world, as src-tauri/src/git/reverting.rs does: a
 * commit HEAD does not hold has nothing to undo, and one that changes
 * `package.json` stops on a conflict there.
 */
export class MockReverter implements Reverter {
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #now: () => Date

  constructor(
    world: MockGitWorld,
    clock: MockClock,
    now: () => Date = () => new Date()
  ) {
    this.#world = world
    this.#clock = clock
    this.#now = now
  }

  async revert(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<IntegrationOutcome, RevertFailure>> {
    await this.#clock.sleep(MOCK_REVERT_LATENCY)
    const repository = this.#world.repository(path)
    const commit = existingCommit(repository, sha)
    const head = requireHead(repository)
    const idle = requireIdle(repository)
    if (!idle.ok) {
      return idle
    }
    const clean = requireClean(repository, "revert")
    if (!clean.ok) {
      return clean
    }
    if (!repository.isAncestor(commit.sha, head)) {
      return fail({
        kind: "nothing-to-commit",
        details: "nothing to commit, working tree clean",
      })
    }
    return succeed(applyRevert(repository, commit, this.#now()))
  }
}
