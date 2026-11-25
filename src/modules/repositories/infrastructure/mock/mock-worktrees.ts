import { GatewayError } from "@/shared/application"
import {
  assertNever,
  fail,
  parseBranchName,
  succeed,
  type BranchName,
  type Result,
} from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockHead } from "@/shared/infrastructure/mock/mock-git-types"

import type {
  RemoveWorktreeFailure,
  WorktreeFailure,
  Worktrees,
} from "../../application/ports/worktrees"
import {
  folderNameOf,
  parseRepositoryPath,
  type RepositoryPath,
} from "../../domain/path"
import type { Repository } from "../../domain/repository"
import {
  worktreeHolding,
  type Worktree,
  type WorktreeRemoval,
  type WorktreeRequest,
  type WorktreeStart,
} from "../../domain/worktree"
import type { MockMachine } from "./mock-machine"

interface MockWorktreeLatency {
  readonly list: number
  readonly add: number
  readonly remove: number
}

/** Long enough for the running state of an add or a removal to be seen. */
const MOCK_WORKTREE_LATENCY: MockWorktreeLatency = {
  list: 100,
  add: 800,
  remove: 500,
}

/**
 * Work trees of the fictional machine's repositories. A new one joins the
 * machine, so it opens as a repository, and the shared world, holding the
 * refs and commits of the repository it is linked to as they were then.
 */
export class MockWorktrees implements Worktrees {
  readonly #machine: MockMachine
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: MockWorktreeLatency
  /** The linked work trees of each repository, by its path. */
  readonly #linked = new Map<string, Worktree[]>()

  constructor(
    machine: MockMachine,
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_WORKTREE_LATENCY
  ) {
    this.#machine = machine
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async list(repository: RepositoryPath): Promise<readonly Worktree[]> {
    await this.#clock.sleep(this.#latency.list)
    return this.#worktreesOf(repository)
  }

  async add({
    repository,
    destination,
    start,
  }: WorktreeRequest): Promise<Result<Repository, WorktreeFailure>> {
    await this.#clock.sleep(this.#latency.add)
    if (this.#machine.isOccupied(destination)) {
      return fail({ kind: "destination-exists", details: null })
    }
    const head = this.#headFor(repository, start)
    if (!head.ok) {
      return head
    }
    const path = parseRepositoryPath(destination)
    if (path === null) {
      throw new Error("A destination folder is always absolute")
    }
    const name = folderNameOf(path)
    this.#machine.add({ path, name })
    this.#world.addWorktree(repository, path, head.value)
    this.#linked.set(repository, [
      ...(this.#linked.get(repository) ?? []),
      {
        path,
        branch: head.value.kind === "branch" ? branchOf(head.value.name) : null,
      },
    ])
    // A mock HEAD is described as the domain describes one.
    return succeed({ path, name, head: head.value })
  }

  async remove({
    repository,
    worktree,
    force,
  }: WorktreeRemoval): Promise<Result<null, RemoveWorktreeFailure>> {
    await this.#clock.sleep(this.#latency.remove)
    if (worktree === repository) {
      throw new GatewayError("failed", {
        cause: new Error(`${worktree} is the main work tree`),
        details: `fatal: '${worktree}' is a main working tree`,
      })
    }
    const linked = this.#linked.get(repository) ?? []
    if (!linked.some(({ path }) => path === worktree)) {
      throw new GatewayError("not-found", {
        cause: new Error(`${worktree} is no work tree of ${repository}`),
        details: `fatal: '${worktree}' is not a working tree`,
      })
    }
    if (!force && this.#isDirty(worktree)) {
      return fail({
        kind: "dirty",
        details: `fatal: '${worktree}' contains modified or untracked files, use --force to delete it`,
      })
    }
    this.#linked.set(
      repository,
      linked.filter(({ path }) => path !== worktree)
    )
    this.#machine.remove(worktree)
    this.#world.removeWorktree(repository, worktree)
    return succeed(null)
  }

  /**
   * Whether git would refuse to remove the work tree without `--force`:
   * anything staged, changed, untracked or unmerged in its working copy.
   */
  #isDirty(worktree: RepositoryPath): boolean {
    const { workTree } = this.#world.repository(worktree)
    return (
      workTree.staged.length > 0 ||
      workTree.unstaged.length > 0 ||
      workTree.conflicted.length > 0
    )
  }

  #worktreesOf(asked: RepositoryPath): readonly Worktree[] {
    // git lists every work tree from any of them, the main one first.
    const repository = this.#mainOf(asked)
    const { head } = this.#world.repository(repository)
    const mainBranch =
      head.kind === "branch"
        ? head.name
        : head.kind === "unborn"
          ? head.branch
          : null
    return [
      {
        path: repository,
        branch: mainBranch === null ? null : branchOf(mainBranch),
      },
      ...(this.#linked.get(repository) ?? []),
    ]
  }

  /** The main work tree `path` is linked to; itself when it is a main one. */
  #mainOf(path: RepositoryPath): RepositoryPath {
    for (const [main, linked] of this.#linked) {
      if (linked.some((worktree) => worktree.path === path)) {
        const parsed = parseRepositoryPath(main)
        if (parsed !== null) return parsed
      }
    }
    return path
  }

  /** What the new work tree checks out, refused as git would. */
  #headFor(
    repository: RepositoryPath,
    start: WorktreeStart
  ): Result<MockHead, WorktreeFailure> {
    const source = this.#world.repository(repository)
    const missing = fail<WorktreeFailure>({
      kind: "start-missing",
      details: null,
    })
    switch (start.kind) {
      case "detached":
        return source.commit(start.commit) === undefined
          ? missing
          : succeed({ kind: "detached", sha: start.commit })
      case "branch": {
        if (source.localBranch(start.branch) === undefined) {
          return missing
        }
        const holder = worktreeHolding(
          this.#worktreesOf(repository),
          start.branch
        )
        return holder === null
          ? succeed({ kind: "branch", name: start.branch })
          : fail({
              kind: "branch-checked-out",
              details: `fatal: '${start.branch}' is already used by worktree at '${holder.path}'`,
            })
      }
      case "new-branch":
        if (source.localBranch(start.branch) !== undefined) {
          return fail({
            kind: "branch-exists",
            details: `fatal: a branch named '${start.branch}' already exists`,
          })
        }
        if (source.commit(start.commit) === undefined) {
          return missing
        }
        source.setLocalBranch({
          name: start.branch,
          tip: start.commit,
          upstream: null,
        })
        return succeed({ kind: "branch", name: start.branch })
      default:
        return assertNever(start)
    }
  }
}

/** A branch of the fictional world: its names are valid by construction. */
function branchOf(name: string): BranchName {
  const branch = parseBranchName(name)
  if (branch === null) {
    throw new Error(`The mock's branch ${name} is not a valid name`)
  }
  return branch
}
