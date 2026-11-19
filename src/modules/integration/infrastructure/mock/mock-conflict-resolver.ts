import type { RepositoryPath } from "@/modules/repositories"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  hookRefusal,
  refusedByHook,
  withFiles,
} from "@/shared/infrastructure/mock/mock-commits"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type { MockOperation } from "@/shared/infrastructure/mock/mock-git-types"

import type { ConflictResolver } from "../../application/ports/conflict-resolver"
import type { OperationStatus } from "../../domain/operation"
import type {
  AbortFailure,
  ContinueFailure,
  IntegrationOutcome,
  ResolveFailure,
} from "../../domain/outcome"
import {
  applyPicks,
  commitOnHead,
  copyOnHead,
  done,
  revertOnHead,
  takeStagedFiles,
} from "./mock-integration"

/** As quick as reading git's state files. */
const MOCK_STATUS_LATENCY = 80
/** As quick as staging a file. */
const MOCK_RESOLVE_LATENCY = 150
/** Long enough for the running state of a continue or an abort to be seen. */
const MOCK_CONTINUE_LATENCY = 300

const NO_OPERATION = {
  kind: "no-operation",
  details: "error: no operation is in progress",
} as const

/**
 * Sees the shared world's operation through (a merge, a squash merge, a
 * cherry-pick, a revert or a rebase), as
 * src-tauri/src/git/operation.rs does: `lanterne` starts with a cherry-pick
 * stopped on three conflicts.
 */
export class MockConflictResolver implements ConflictResolver {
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

  async status(path: RepositoryPath): Promise<OperationStatus> {
    await this.#clock.sleep(MOCK_STATUS_LATENCY)
    const repository = this.#world.repository(path)
    const conflicts = repository.workTree.conflicted.map(({ path, kind }) => ({
      path,
      kind,
    }))
    const { operation } = repository
    return operation === null
      ? { kind: "idle", conflicts }
      : { kind: "in-progress", operation: operation.kind, conflicts }
  }

  async markResolved(
    path: RepositoryPath,
    file: string
  ): Promise<Result<null, ResolveFailure>> {
    await this.#clock.sleep(MOCK_RESOLVE_LATENCY)
    const repository = this.#world.repository(path)
    const { workTree } = repository
    if (!workTree.isConflicted(file)) {
      return fail(
        repository.operation === null
          ? NO_OPERATION
          : { kind: "not-found", details: `${file} is not unmerged` }
      )
    }
    workTree.resolve(file)
    return succeed(null)
  }

  async continue(
    path: RepositoryPath
  ): Promise<Result<IntegrationOutcome, ContinueFailure>> {
    await this.#clock.sleep(MOCK_CONTINUE_LATENCY)
    const repository = this.#world.repository(path)
    const { operation } = repository
    if (operation === null) {
      return fail(NO_OPERATION)
    }
    if (repository.workTree.conflicted.length > 0) {
      return fail({
        kind: "unmerged-files",
        details:
          "error: Committing is not possible because you have unmerged files.",
      })
    }
    return this.#finish(repository, operation)
  }

  async abort(path: RepositoryPath): Promise<Result<null, AbortFailure>> {
    await this.#clock.sleep(MOCK_CONTINUE_LATENCY)
    const repository = this.#world.repository(path)
    const { operation } = repository
    if (operation === null) {
      return fail(NO_OPERATION)
    }
    if (operation.kind === "rebase") {
      // Back to the branch as it was before the rebase.
      repository.setBranchTip(operation.branch, operation.originalTip)
    } else if (
      operation.kind === "cherry-pick" ||
      operation.kind === "revert"
    ) {
      // Back to the HEAD the sequence started from.
      const { head } = repository
      if (head.kind === "branch") {
        repository.setBranchTip(head.name, operation.originalHead)
      } else {
        repository.setHead({ kind: "detached", sha: operation.originalHead })
      }
    }
    // `reset --merge`: the index the operation changed goes back to HEAD.
    repository.workTree.clearConflicts()
    repository.workTree.takeStaged()
    repository.setOperation(null)
    return succeed(null)
  }

  /** Commits what the operation stopped on, then goes on with the rest. */
  #finish(
    repository: MockGitRepository,
    operation: MockOperation
  ): Result<IntegrationOutcome, ContinueFailure> {
    const now = this.#now()
    switch (operation.kind) {
      case "merge":
        repository.setOperation(null)
        return succeed(
          commitOnHead(
            repository,
            {
              otherParents: [operation.theirs],
              message: operation.message,
              files: withFiles(operation.files, takeStagedFiles(repository)),
            },
            now
          )
        )
      case "squash-merge": {
        const { message } = operation
        if (refusedByHook(message.subject, message.body)) {
          return fail({ kind: "hook-failed", details: hookRefusal() })
        }
        const files = withFiles(operation.files, takeStagedFiles(repository))
        if (files.length === 0) {
          return fail({
            kind: "nothing-to-commit",
            details: "nothing is staged",
          })
        }
        repository.setOperation(null)
        return succeed(commitOnHead(repository, { message, files }, now))
      }
      case "cherry-pick": {
        const current = repository.commit(operation.current)
        if (current !== undefined) {
          copyOnHead(
            repository,
            current,
            operation.recordOrigin,
            takeStagedFiles(repository),
            now
          )
        }
        repository.setOperation(null)
        return succeed(
          applyPicks(
            repository,
            {
              originalHead: operation.originalHead,
              commits: operation.remaining,
              recordOrigin: operation.recordOrigin,
            },
            now
          )
        )
      }
      case "revert": {
        const current = repository.commit(operation.current)
        if (current !== undefined) {
          revertOnHead(repository, current, takeStagedFiles(repository), now)
        }
        repository.setOperation(null)
        return succeed(done(repository))
      }
      case "rebase": {
        // The commit stopped on, with what was staged to resolve it, then
        // the rest replayed as they are.
        const commits = [operation.current, ...operation.remaining]
        for (const [index, sha] of commits.entries()) {
          const commit = repository.commit(sha)
          if (commit !== undefined) {
            copyOnHead(
              repository,
              commit,
              false,
              index === 0 ? takeStagedFiles(repository) : [],
              now
            )
          }
        }
        repository.setOperation(null)
        return succeed(done(repository))
      }
      default:
        return assertNever(operation)
    }
  }
}
