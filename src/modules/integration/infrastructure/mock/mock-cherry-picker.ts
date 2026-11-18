import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import type { CherryPicker } from "../../application/ports/cherry-picker"
import type { CherryPickRequest } from "../../domain/cherry-pick"
import type {
  CherryPickFailure,
  IntegrationOutcome,
} from "../../domain/outcome"
import {
  applyPicks,
  picksInOrder,
  requireClean,
  requireHead,
  requireIdle,
} from "./mock-integration"

/** Long enough for the running state of a cherry-pick to be seen. */
const MOCK_CHERRY_PICK_LATENCY = 400

/**
 * Cherry-picks in the shared world, as src-tauri/src/git/cherry_picking.rs
 * does: oldest first, a commit HEAD holds dropped, and one that changes
 * `package.json`, or one of `origin/feat/export-pdf`, stopping on a
 * conflict in `package.json`.
 */
export class MockCherryPicker implements CherryPicker {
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

  async cherryPick(
    path: RepositoryPath,
    { commits, recordOrigin }: CherryPickRequest
  ): Promise<Result<IntegrationOutcome, CherryPickFailure>> {
    await this.#clock.sleep(MOCK_CHERRY_PICK_LATENCY)
    const repository = this.#world.repository(path)
    const ordered = picksInOrder(repository, commits)
    const head = requireHead(repository)
    const idle = requireIdle(repository)
    if (!idle.ok) {
      return idle
    }
    // --empty=drop: a commit HEAD holds already brings nothing.
    const pending = ordered.filter(
      ({ sha }) => !repository.isAncestor(sha, head)
    )
    if (pending.length === 0) {
      return fail({
        kind: "nothing-to-commit",
        details: ordered
          .map(
            ({ sha, subject }) =>
              `dropping ${sha} ${subject} -- patch contents already upstream`
          )
          .join("\n"),
      })
    }
    const clean = requireClean(repository, "cherry-pick")
    if (!clean.ok) {
      return clean
    }
    return succeed(
      applyPicks(
        repository,
        {
          originalHead: head,
          commits: pending.map(({ sha }) => sha),
          recordOrigin,
        },
        this.#now()
      )
    )
  }
}
