import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type { MockUpstream } from "@/shared/infrastructure/mock/mock-git-types"

import type { CommitSha } from "@/modules/history"

import type { BranchOperations } from "../../application/ports/branch-operations"
import type { BranchName } from "../../domain/branch-name"
import type {
  BranchStart,
  CheckedOut,
  CheckoutFailure,
  CheckoutTarget,
  CommitCheckoutFailure,
  CreateBranchFailure,
  CreateBranchRequest,
  DeleteBranchFailure,
  DeleteBranchRequest,
} from "../../domain/operations"
import {
  existingLocalBranch,
  MOCK_OVERWRITE_WORD,
  mockBranchName,
} from "./mock-branches"

/** Long enough for the running state of a checkout to be seen. */
const MOCK_OPERATION_LATENCY = 250

function overwriteDetails(
  paths: readonly string[] = ["src/app/app-layout.tsx"]
): string {
  return [
    "error: Your local changes to the following files would be overwritten by checkout:",
    ...paths.map((path) => `\t${path}`),
    "Please commit your changes or stash them before you switch branches.",
    "Aborting",
  ].join("\n")
}

/**
 * The files with local changes, staged or not, that checking `sha` out
 * would overwrite: in the mock, those the commit itself changed. Git
 * compares whole trees; the commit's own files are enough to try it.
 */
function overwrittenBy(
  repository: MockGitRepository,
  sha: string
): readonly string[] {
  const changed = new Set(
    repository.commit(sha)?.files.map(({ path }) => path) ?? []
  )
  const { staged, unstaged } = repository.workTree
  return [
    ...new Set(
      [...staged, ...unstaged]
        .filter(
          ({ status, path }) => status !== "untracked" && changed.has(path)
        )
        .map(({ path }) => path)
    ),
  ].sort()
}

/** Whether switching to `name` would lose local changes, in the mock. */
function wouldOverwrite(name: string): boolean {
  return name.includes(MOCK_OVERWRITE_WORD)
}

/** Checks out, creates and deletes branches of the shared world, as git. */
export class MockBranchOperations implements BranchOperations {
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: number

  constructor(
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_OPERATION_LATENCY
  ) {
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async checkout(
    path: RepositoryPath,
    target: CheckoutTarget
  ): Promise<Result<CheckedOut, CheckoutFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const local = localBranchFor(repository, target)
    if (!local.ok) {
      return local
    }
    if (wouldOverwrite(local.value.name)) {
      return fail({ kind: "would-overwrite", details: overwriteDetails() })
    }
    const { name, create } = local.value
    create?.()
    repository.setHead({ kind: "branch", name })
    return succeed({ branch: name, created: create !== undefined })
  }

  async checkoutCommit(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<CommitSha, CommitCheckoutFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    if (repository.commit(sha) === undefined) {
      throw new GatewayError("not-found", {
        details: `fatal: no commit is named ${sha}`,
      })
    }
    const overwritten = overwrittenBy(repository, sha)
    if (overwritten.length > 0) {
      return fail({
        kind: "would-overwrite",
        details: overwriteDetails(overwritten),
      })
    }
    repository.setHead({ kind: "detached", sha })
    return succeed(sha)
  }

  async create(
    path: RepositoryPath,
    { name, start, checkout }: CreateBranchRequest
  ): Promise<Result<BranchName, CreateBranchFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    if (repository.localBranch(name) !== undefined) {
      return fail({
        kind: "branch-exists",
        details: `fatal: a branch named '${name}' already exists`,
      })
    }
    const tip = startTip(repository, start)
    if (tip === null) {
      return fail({
        kind: "start-not-found",
        details: "fatal: not a valid object name",
      })
    }
    if (checkout && wouldOverwrite(name)) {
      return fail({ kind: "would-overwrite", details: overwriteDetails() })
    }
    repository.setLocalBranch({ name, tip, upstream: null })
    if (checkout) {
      repository.setHead({ kind: "branch", name })
    }
    return succeed(name)
  }

  async delete(
    path: RepositoryPath,
    { name, force }: DeleteBranchRequest
  ): Promise<Result<BranchName, DeleteBranchFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const { head } = repository
    if (head.kind === "branch" && head.name === name) {
      return fail({ kind: "current-branch" })
    }
    const branch = existingLocalBranch(repository, name)
    if (!force && !isMerged(repository, branch.tip, branch.upstream)) {
      return fail({
        kind: "not-fully-merged",
        details: `error: the branch '${name}' is not fully merged\nhint: If you are sure you want to delete it, run 'git branch -D ${name}'`,
      })
    }
    repository.deleteLocalBranch(name)
    return succeed(name)
  }
}

/**
 * The local branch a checkout switches to, and how to make it when it is a
 * new one tracking a remote branch.
 */
function localBranchFor(
  repository: MockGitRepository,
  target: CheckoutTarget
): Result<
  { readonly name: BranchName; readonly create?: () => void },
  CheckoutFailure
> {
  if (target.kind === "local") {
    existingLocalBranch(repository, target.name)
    return succeed({ name: target.name })
  }
  const { remote, name } = target
  const tracked = repository.remoteBranch(remote, name)
  if (tracked === undefined) {
    throw new GatewayError("not-found", {
      details: `fatal: invalid reference: ${remote}/${name}`,
    })
  }
  const tracking = repository.localBranches.filter(
    ({ upstream }) => upstream?.remote === remote && upstream.name === name
  )
  const existing =
    tracking.find((branch) => branch.name === name) ?? tracking[0]
  if (existing !== undefined) {
    return succeed({ name: mockBranchName(existing.name) })
  }
  if (repository.localBranch(name) !== undefined) {
    return fail({
      kind: "branch-exists",
      details: `fatal: a branch named '${name}' already exists`,
    })
  }
  return succeed({
    name,
    create: () => {
      repository.setLocalBranch({
        name,
        tip: tracked.tip,
        upstream: { remote, name },
      })
    },
  })
}

/** The commit a new branch starts at, or null when there is none. */
function startTip(
  repository: MockGitRepository,
  start: BranchStart
): string | null {
  switch (start.kind) {
    case "head":
      return repository.headSha
    case "local":
      return repository.localBranch(start.name)?.tip ?? null
    case "remote":
      return repository.remoteBranch(start.remote, start.name)?.tip ?? null
    case "commit":
      return repository.commit(start.sha)?.sha ?? null
    default:
      return assertNever(start)
  }
}

/**
 * Whether `git branch -d` deletes a branch at `tip`: merged into its
 * upstream when it has one, else into HEAD.
 */
function isMerged(
  repository: MockGitRepository,
  tip: string,
  upstream: MockUpstream | null
): boolean {
  const tracked =
    upstream === null
      ? undefined
      : repository.remoteBranch(upstream.remote, upstream.name)
  const into = tracked?.tip ?? repository.headSha
  return into !== null && repository.isAncestor(tip, into)
}
