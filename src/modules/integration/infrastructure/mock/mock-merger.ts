import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  hookRefusal,
  refusedByHook,
} from "@/shared/infrastructure/mock/mock-commits"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type { MockMessage } from "@/shared/infrastructure/mock/mock-git-types"

import type { Merger } from "../../application/ports/merger"
import {
  mergeSourceLabel,
  type MergeMode,
  type MergePreview,
  type MergeSource,
} from "../../domain/merge"
import type { IntegrationOutcome, MergeFailure } from "../../domain/outcome"
import {
  commitOnHead,
  fastForward,
  filesBroughtBy,
  MOCK_CONFLICT_WORD,
  MOCK_MERGE_CONFLICTS,
  mergeCommit,
  notFastForward,
  requireClean,
  requireHead,
  requireIdle,
  stop,
} from "./mock-integration"

/** As quick as counting commits. */
const MOCK_PREVIEW_LATENCY = 120
/** Long enough for the running state of a merge to be seen. */
const MOCK_MERGE_LATENCY = 400

/**
 * Merges in the shared world, as src-tauri/src/git/merging.rs does: a
 * source whose name holds "conflit" stops on conflicts, local changes to
 * tracked files are in the way, and a squash message saying "WIP" is
 * refused by the commit hook.
 */
export class MockMerger implements Merger {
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

  async preview(
    path: RepositoryPath,
    source: MergeSource
  ): Promise<MergePreview> {
    await this.#clock.sleep(MOCK_PREVIEW_LATENCY)
    const repository = this.#world.repository(path)
    const theirs = sourceTip(repository, source)
    const head = requireHead(repository)
    const commits = repository.onlyIn(theirs, head).length
    return {
      commits,
      fastForward: commits > 0 && repository.isAncestor(head, theirs),
    }
  }

  async merge(
    path: RepositoryPath,
    source: MergeSource,
    mode: MergeMode
  ): Promise<Result<IntegrationOutcome, MergeFailure>> {
    await this.#clock.sleep(MOCK_MERGE_LATENCY)
    if (mode.kind === "squash" && mode.message.summary.trim() === "") {
      throw new GatewayError("failed", { details: "a squash needs a summary" })
    }
    const repository = this.#world.repository(path)
    const theirs = sourceTip(repository, source)
    const head = requireHead(repository)
    const idle = requireIdle(repository)
    if (!idle.ok) {
      return idle
    }
    if (repository.isAncestor(theirs, head)) {
      return succeed({ kind: "up-to-date" })
    }
    const clean = requireClean(repository, "merge")
    if (!clean.ok) {
      return clean
    }
    const conflicts = source.name.includes(MOCK_CONFLICT_WORD)
    const files = filesBroughtBy(repository.onlyIn(theirs, head))
    switch (mode.kind) {
      case "merge-commit": {
        const subject = mergeTitle(source)
        return succeed(
          conflicts
            ? stop(
                repository,
                {
                  kind: "merge",
                  theirs,
                  message: { subject, body: "" },
                  files,
                },
                MOCK_MERGE_CONFLICTS
              )
            : mergeCommit(repository, theirs, subject, this.#now())
        )
      }
      case "squash": {
        const message: MockMessage = {
          subject: mode.message.summary.trim(),
          body: mode.message.description?.trim() ?? "",
        }
        if (conflicts) {
          return succeed(
            stop(
              repository,
              { kind: "squash-merge", message, files },
              MOCK_MERGE_CONFLICTS
            )
          )
        }
        if (refusedByHook(message.subject, message.body)) {
          return fail({ kind: "hook-failed", details: hookRefusal() })
        }
        return succeed(
          commitOnHead(repository, { message, files }, this.#now())
        )
      }
      case "fast-forward":
        return repository.isAncestor(head, theirs)
          ? succeed(fastForward(repository, theirs))
          : fail(notFastForward())
      default:
        return assertNever(mode)
    }
  }
}

/** The merge commit's message, as merging.rs words it. */
function mergeTitle(source: MergeSource): string {
  return source.kind === "local"
    ? `Merge branch '${source.name}'`
    : `Merge remote-tracking branch '${mergeSourceLabel(source)}'`
}

/** The source's tip, refused when gone or when it is HEAD's own branch. */
function sourceTip(repository: MockGitRepository, source: MergeSource): string {
  switch (source.kind) {
    case "local": {
      const branch = repository.localBranch(source.name)
      if (branch === undefined) {
        throw new GatewayError("not-found", {
          details: `error: branch '${source.name}' not found`,
        })
      }
      const { head } = repository
      if (head.kind === "branch" && head.name === source.name) {
        throw new GatewayError("conflict", {
          details: `${source.name} is the branch checked out`,
        })
      }
      return branch.tip
    }
    case "remote": {
      const branch = repository.remoteBranch(source.remote, source.name)
      if (branch === undefined) {
        throw new GatewayError("not-found", {
          details: `error: remote branch '${mergeSourceLabel(source)}' not found`,
        })
      }
      return branch.tip
    }
    default:
      return assertNever(source)
  }
}
