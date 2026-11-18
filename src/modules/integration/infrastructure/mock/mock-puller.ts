import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import {
  isOffline,
  offlineDetails,
} from "@/shared/infrastructure/mock/mock-network"

import type { Puller } from "../../application/ports/puller"
import type { IntegrationOutcome, PullFailure } from "../../domain/outcome"
import type { PullIntoRequest, PullMode } from "../../domain/pull"
import {
  fastForward,
  mergeCommit,
  mockSha,
  notFastForward,
  rebaseOnto,
  requireClean,
  requireIdle,
} from "./mock-integration"

/** Long enough for the running state of a pull, which fetches, to be seen. */
const MOCK_PULL_LATENCY = 900

/**
 * Pulls in the shared world, as src-tauri/src/git/pulling.rs does: the
 * remote's branch is fetched (what others pushed comes in), then brought
 * into the local branch. `lanterne` finds no network.
 */
export class MockPuller implements Puller {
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

  async pullCurrent(
    path: RepositoryPath,
    mode: PullMode
  ): Promise<Result<IntegrationOutcome, PullFailure>> {
    await this.#clock.sleep(MOCK_PULL_LATENCY)
    const repository = this.#world.repository(path)
    const { head } = repository
    if (head.kind !== "branch") {
      return fail({
        kind: "no-upstream",
        details: "HEAD is detached: there is no branch to pull",
      })
    }
    const upstream = repository.localBranch(head.name)?.upstream ?? null
    if (upstream === null) {
      return fail({
        kind: "no-upstream",
        details: `${head.name} has no upstream`,
      })
    }
    const idle = requireIdle(repository)
    if (!idle.ok) {
      return idle
    }
    if (isOffline(path)) {
      return fail({ kind: "network", details: offlineDetails(upstream.remote) })
    }
    return this.#integrate(repository, upstream.remote, upstream.name, mode)
  }

  async pullInto(
    path: RepositoryPath,
    { remote, name, into, mode }: PullIntoRequest
  ): Promise<Result<IntegrationOutcome, PullFailure>> {
    await this.#clock.sleep(MOCK_PULL_LATENCY)
    const repository = this.#world.repository(path)
    if (!repository.remoteNames.includes(remote)) {
      throw new GatewayError("not-found", {
        details: `fatal: '${remote}' does not appear to be a git repository`,
      })
    }
    const local = repository.localBranch(into)
    if (local === undefined) {
      throw new GatewayError("not-found", {
        details: `error: branch '${into}' not found`,
      })
    }
    const { head } = repository
    if (head.kind === "branch" && head.name === into) {
      const idle = requireIdle(repository)
      if (!idle.ok) {
        return idle
      }
      if (isOffline(path)) {
        return fail({ kind: "network", details: offlineDetails(remote) })
      }
      return this.#integrate(repository, remote, name, mode)
    }
    if (mode !== "fast-forward") {
      throw new GatewayError("failed", {
        details: `${into} is not checked out: only a fast-forward can update it`,
      })
    }
    if (isOffline(path)) {
      return fail({ kind: "network", details: offlineDetails(remote) })
    }
    const theirs = fetched(repository, remote, name)
    if (repository.isAncestor(theirs, local.tip)) {
      return succeed({ kind: "up-to-date" })
    }
    if (!repository.isAncestor(local.tip, theirs)) {
      return fail({
        kind: "not-fast-forward",
        details: ` ! [rejected]        ${name} -> ${into}  (non-fast-forward)`,
      })
    }
    repository.setBranchTip(into, theirs)
    // The branch moved, not HEAD: `done` names its new tip.
    return succeed({ kind: "done", head: mockSha(theirs) })
  }

  /** Fetches `remote`'s `name`, then brings it into HEAD's branch. */
  #integrate(
    repository: MockGitRepository,
    remote: string,
    name: string,
    mode: PullMode
  ): Result<IntegrationOutcome, PullFailure> {
    const theirs = fetched(repository, remote, name)
    const head = repository.headSha
    if (head === null) {
      throw new GatewayError("failed", { details: "HEAD has no commit yet" })
    }
    if (repository.isAncestor(theirs, head)) {
      return succeed({ kind: "up-to-date" })
    }
    const clean = requireClean(repository, "merge")
    if (!clean.ok) {
      return clean
    }
    if (repository.isAncestor(head, theirs)) {
      return succeed(fastForward(repository, theirs))
    }
    switch (mode) {
      case "merge":
        return succeed(
          mergeCommit(
            repository,
            theirs,
            `Merge branch '${name}' of github.com:vous/${remote}`,
            this.#now()
          )
        )
      case "rebase":
        return succeed(rebaseOnto(repository, theirs, this.#now()))
      case "fast-forward":
        return fail(notFastForward())
      default:
        return assertNever(mode)
    }
  }
}

/** The remote's branch, fetched into its remote-tracking branch. */
function fetched(
  repository: MockGitRepository,
  remote: string,
  name: string
): string {
  const onRemote = repository.remoteServerBranch(remote, name)
  if (onRemote === undefined) {
    throw new GatewayError("not-found", {
      details: `fatal: couldn't find remote ref refs/heads/${name}`,
    })
  }
  repository.setRemoteBranch(onRemote)
  return onRemote.tip
}
