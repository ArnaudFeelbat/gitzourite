import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import {
  isOffline,
  offlineDetails,
} from "@/shared/infrastructure/mock/mock-network"

import type { RemoteSync } from "../../application/ports/remote-sync"
import { DEFAULT_REMOTE, type RemoteBranchRef } from "../../domain/branch"
import { isProtectedBranch, type BranchName } from "../../domain/branch-name"
import type {
  DeleteRemoteBranchFailure,
  FetchFailure,
  ForcePushFailure,
  ForcePushRequest,
  Pushed,
  PushFailure,
} from "../../domain/operations"
import { existingLocalBranch, mockBranchName } from "./mock-branches"

/** Long enough for the running state of a fetch or a push to be seen. */
const MOCK_REMOTE_LATENCY = 900

/** Where a push sends a branch, and whether it sets the upstream. */
interface Destination {
  readonly remote: string
  readonly name: BranchName
  readonly setUpstream: boolean
}

/** The shared world's remotes: what others pushed, and what we push. */
export class MockRemoteSync implements RemoteSync {
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: number

  constructor(
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_REMOTE_LATENCY
  ) {
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async fetch(path: RepositoryPath): Promise<Result<null, FetchFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    if (isOffline(path)) {
      return fail({ kind: "network", details: offlineDetails(DEFAULT_REMOTE) })
    }
    for (const remote of repository.remoteNames) {
      const onRemote = repository.remoteServerBranches(remote)
      for (const branch of onRemote) {
        repository.setRemoteBranch(branch)
      }
      // --prune: what the remote deleted goes here too.
      for (const tracked of repository.remoteBranches) {
        if (
          tracked.remote === remote &&
          !onRemote.some(({ name }) => name === tracked.name)
        ) {
          repository.deleteRemoteBranch(tracked)
        }
      }
      repository.followTags(remote)
    }
    return succeed(null)
  }

  async push(
    path: RepositoryPath,
    name: BranchName
  ): Promise<Result<Pushed, PushFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const destination = destinationOf(repository, name)
    if (!destination.ok) {
      return destination
    }
    if (isOffline(path)) {
      return fail({
        kind: "network",
        details: offlineDetails(destination.value.remote),
      })
    }
    const { tip } = existingLocalBranch(repository, name)
    const onRemote = repository.remoteServerBranch(
      destination.value.remote,
      destination.value.name
    )
    if (onRemote !== undefined && !repository.isAncestor(onRemote.tip, tip)) {
      return fail({
        kind: "rejected",
        details: rejectionDetails(name, destination.value, "fetch first"),
      })
    }
    return succeed(publish(repository, name, tip, destination.value))
  }

  async deleteRemote(
    path: RepositoryPath,
    branch: RemoteBranchRef
  ): Promise<Result<RemoteBranchRef, DeleteRemoteBranchFailure>> {
    await this.#clock.sleep(this.#latency)
    if (isProtectedBranch(branch.name)) {
      return fail({ kind: "protected-branch" })
    }
    const repository = this.#world.repository(path)
    if (!repository.remoteNames.includes(branch.remote)) {
      return fail({ kind: "no-remote" })
    }
    if (isOffline(path)) {
      return fail({ kind: "network", details: offlineDetails(branch.remote) })
    }
    // By its full ref, git deletes a branch the remote no longer has too:
    // the remote-tracking branch goes all the same.
    const deleted = { ...branch, tip: "" }
    repository.deleteRemoteServerBranch(deleted)
    repository.deleteRemoteBranch(deleted)
    return succeed(branch)
  }

  async forcePush(
    path: RepositoryPath,
    { name, expected }: ForcePushRequest
  ): Promise<Result<Pushed, ForcePushFailure>> {
    await this.#clock.sleep(this.#latency)
    if (isProtectedBranch(name)) {
      return fail({ kind: "protected-branch" })
    }
    const repository = this.#world.repository(path)
    const destination = destinationOf(repository, name)
    if (!destination.ok) {
      return destination
    }
    if (isProtectedBranch(destination.value.name)) {
      return fail({ kind: "protected-branch" })
    }
    if (isOffline(path)) {
      return fail({
        kind: "network",
        details: offlineDetails(destination.value.remote),
      })
    }
    const { tip } = existingLocalBranch(repository, name)
    const onRemote = repository.remoteServerBranch(
      destination.value.remote,
      destination.value.name
    )
    // The lease: the remote branch must still be where it was seen.
    if (onRemote?.tip !== expected) {
      return fail({
        kind: "rejected",
        details: rejectionDetails(name, destination.value, "stale info"),
      })
    }
    return succeed(publish(repository, name, tip, destination.value))
  }
}

/** The branch's upstream, or `origin` as its new one. */
function destinationOf(
  repository: MockGitRepository,
  name: BranchName
): Result<Destination, { readonly kind: "no-remote" }> {
  const { upstream } = existingLocalBranch(repository, name)
  if (upstream !== null) {
    if (upstream.remote === ".") {
      throw new GatewayError("failed", {
        details: `fatal: '${name}' tracks a local branch; there is no remote to push to`,
      })
    }
    return succeed({
      remote: upstream.remote,
      name: mockBranchName(upstream.name),
      setUpstream: false,
    })
  }
  return repository.remoteNames.includes(DEFAULT_REMOTE)
    ? succeed({ remote: DEFAULT_REMOTE, name, setUpstream: true })
    : fail({ kind: "no-remote" })
}

/** The remote and its remote-tracking branch now at `tip`. */
function publish(
  repository: MockGitRepository,
  name: BranchName,
  tip: string,
  destination: Destination
): Pushed {
  const remoteBranch = {
    remote: destination.remote,
    name: destination.name,
    tip,
  }
  repository.setRemoteServerBranch(remoteBranch)
  repository.setRemoteBranch(remoteBranch)
  if (destination.setUpstream) {
    repository.setLocalBranch({
      name,
      tip,
      upstream: { remote: destination.remote, name: destination.name },
    })
  }
  return {
    remote: destination.remote,
    branch: destination.name,
    upstreamSet: destination.setUpstream,
  }
}

function rejectionDetails(
  name: BranchName,
  { remote, name: remoteName }: Destination,
  reason: string
): string {
  return [
    `To github.com:vous/${remote}.git`,
    ` ! [rejected]        ${name} -> ${remoteName} (${reason})`,
    `error: failed to push some refs to 'github.com:vous/${remote}.git'`,
  ].join("\n")
}
