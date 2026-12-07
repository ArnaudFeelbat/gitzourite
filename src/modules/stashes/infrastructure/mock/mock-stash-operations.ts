import { shortSha, type CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import { freshSha } from "@/shared/infrastructure/mock/mock-commits"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockChange,
  MockStash,
} from "@/shared/infrastructure/mock/mock-git-types"
import { MOCK_STASH_CONFLICT_FILE } from "@/shared/infrastructure/mock/mock-seed"

import type { StashOperations } from "../../application/ports/stash-operations"
import type {
  StashApplyFailure,
  StashDropFailure,
  StashOutcome,
  StashPushFailure,
} from "../../domain/stash"
import { mockSha } from "./mock-stash-catalog"

/** Long enough for the running state of a stash operation to be seen. */
const MOCK_STASH_LATENCY = 400

/** What a stash names the branch with when HEAD is detached. */
const DETACHED = "(no branch)"

/** What git says when an apply would lose local changes to `paths`. */
function overwriteDetails(paths: readonly string[]): string {
  return [
    "error: Your local changes to the following files would be overwritten by merge:",
    ...paths.map((path) => `\t${path}`),
    "Please commit your changes or stash them before you merge.",
    "Aborting",
  ].join("\n")
}

/** What git says when an untracked file of a stash is in the way. */
function untrackedDetails(paths: readonly string[]): string {
  return [
    ...paths.map((path) => `${path} already exists, no checkout`),
    "error: could not restore untracked files from stash",
  ].join("\n")
}

/** What refuses any stash operation but a drop. */
type Busy = Extract<
  StashPushFailure,
  { readonly kind: "operation-in-progress" | "unmerged-files" }
>

/** Why the repository refuses a stash operation now, if it does. */
function busy(repository: MockGitRepository): Busy | null {
  if (repository.operation !== null) {
    return { kind: "operation-in-progress", details: null }
  }
  if (repository.workTree.conflicted.length > 0) {
    return { kind: "unmerged-files", details: null }
  }
  return null
}

/** The shared world's stashes, as `git stash` changes them. */
export class MockStashOperations implements StashOperations {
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

  async push(path: RepositoryPath): Promise<Result<null, StashPushFailure>> {
    await this.#clock.sleep(MOCK_STASH_LATENCY)
    const repository = this.#world.repository(path)
    const head = repository.headSha
    const commit = head === null ? undefined : repository.commit(head)
    if (head === null || commit === undefined) {
      // As git: there is nothing to stash on before the first commit.
      throw new GatewayError("failed", {
        cause: new Error("You do not have the initial commit yet"),
      })
    }
    const refusal = busy(repository)
    if (refusal !== null) {
      return fail(refusal)
    }
    const { workTree } = repository
    // A file partly staged is stashed once, as its index side says.
    const changes = new Map<string, MockChange>()
    for (const change of [...workTree.staged, ...workTree.unstaged]) {
      if (!changes.has(change.path)) {
        changes.set(change.path, change)
      }
    }
    if (changes.size === 0) {
      return fail({ kind: "nothing-to-stash", details: null })
    }
    const branch =
      repository.head.kind === "branch" ? repository.head.name : DETACHED
    const message = `WIP on ${branch}: ${shortSha(mockSha(head))} ${commit.subject}`
    const date = this.#now()
    repository.pushStash({
      sha: freshSha(
        repository.commits.length + repository.stashes.length,
        [head],
        `${message}@${date.toISOString()}`
      ),
      base: head,
      message,
      date,
      changes: [...changes.values()],
    })
    workTree.discardAll()
    return succeed(null)
  }

  async apply(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<StashOutcome, StashApplyFailure>> {
    await this.#clock.sleep(MOCK_STASH_LATENCY)
    const repository = this.#world.repository(path)
    const stash = repository.stash(sha)
    if (stash === undefined) {
      return fail({ kind: "not-found", details: null })
    }
    return this.#apply(repository, stash)
  }

  async pop(
    path: RepositoryPath,
    sha: CommitSha | null
  ): Promise<Result<StashOutcome, StashApplyFailure>> {
    await this.#clock.sleep(MOCK_STASH_LATENCY)
    const repository = this.#world.repository(path)
    const stash = sha === null ? repository.stashes[0] : repository.stash(sha)
    if (stash === undefined) {
      return fail({ kind: "not-found", details: null })
    }
    const outcome = this.#apply(repository, stash)
    if (outcome.ok && outcome.value.kind === "applied") {
      repository.dropStash(stash.sha)
    }
    return outcome
  }

  async drop(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<null, StashDropFailure>> {
    await this.#clock.sleep(MOCK_STASH_LATENCY)
    const repository = this.#world.repository(path)
    if (repository.stash(sha) === undefined) {
      return fail({ kind: "not-found", details: null })
    }
    repository.dropStash(sha)
    return succeed(null)
  }

  /**
   * Puts the stash's changes back in the work tree. Refused, changing
   * nothing, where the working copy has a change of its own to a file the
   * stash holds; a change to `package.json` conflicts there, as if the
   * history had changed it since.
   */
  #apply(
    repository: MockGitRepository,
    stash: MockStash
  ): Result<StashOutcome, StashApplyFailure> {
    const refusal = busy(repository)
    if (refusal !== null) {
      return fail(refusal)
    }
    const { workTree } = repository
    const local = (change: MockChange) =>
      workTree.change("staged", change.path) !== undefined ||
      workTree.change("unstaged", change.path) !== undefined
    const inTheWay = stash.changes.filter(local)
    if (inTheWay.length > 0) {
      const untracked = inTheWay.filter(({ status }) => status === "untracked")
      return fail({
        kind: "would-overwrite",
        details:
          untracked.length === inTheWay.length
            ? untrackedDetails(untracked.map(({ path }) => path))
            : overwriteDetails(inTheWay.map(({ path }) => path)),
      })
    }
    const conflicts: string[] = []
    for (const change of stash.changes) {
      if (change.path === MOCK_STASH_CONFLICT_FILE) {
        conflicts.push(change.path)
      } else if (change.status === "added") {
        workTree.writeStaged(change)
      } else {
        workTree.write(change)
      }
    }
    if (conflicts.length > 0) {
      workTree.setConflicts(
        conflicts.map((path) => ({ path, kind: "both-modified" }))
      )
      return succeed({ kind: "conflicted", conflicts })
    }
    return succeed({ kind: "applied" })
  }
}
