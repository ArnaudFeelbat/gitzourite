import {
  parseRepositoryPath,
  type RepositoryPath,
} from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockChange,
  MockCommit,
  MockUpstream,
} from "@/shared/infrastructure/mock/mock-git-types"

import type { CommitSha } from "@/modules/history"

import type { BranchOperations } from "../../application/ports/branch-operations"
import type { BranchName } from "../../domain/branch-name"
import type {
  BranchStart,
  BranchUpdate,
  CheckedOut,
  CheckoutFailure,
  CheckoutTarget,
  CommitCheckoutFailure,
  CreateBranchFailure,
  CreateBranchRequest,
  DeleteBranchFailure,
  DeleteBranchRequest,
  RenameBranchFailure,
  RenameBranchRequest,
  ResetFailure,
  ResetMode,
  ResetRequest,
  SetUpstreamRequest,
} from "../../domain/operations"
import {
  existingLocalBranch,
  MOCK_OVERWRITE_WORD,
  mockBranchName,
  mockSha,
} from "./mock-branches"

/** Long enough for the running state of an operation to be seen. */
const MOCK_OPERATION_LATENCY = 250

/**
 * A checkout of a large work tree takes seconds: long enough, past the
 * delay before the checkout's progress dialog shows, to see that dialog.
 */
const MOCK_CHECKOUT_LATENCY = 1200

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

/** What `git merge --ff-only` says when it refuses for local changes. */
function mergeOverwriteDetails(paths: readonly string[]): string {
  return [
    "error: Your local changes to the following files would be overwritten by merge:",
    ...paths.map((path) => `\t${path}`),
    "Please commit your changes or stash them before you merge.",
    "Aborting",
  ].join("\n")
}

/**
 * The files with local changes, staged or not, that bringing `commits` into
 * the work tree would overwrite: in the mock, those the commits themselves
 * changed. Git compares whole trees; the commits' own files are enough to
 * try it.
 */
function overwrittenBy(
  repository: MockGitRepository,
  commits: readonly MockCommit[]
): readonly string[] {
  const changed = new Set(
    commits.flatMap(({ files }) => files.map(({ path }) => path))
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

/**
 * Why nothing can be checked out in `repository` now: an operation stopped
 * in progress, or files left unmerged; null when nothing stands in the
 * way. As src-tauri, which refuses before git runs, there are no details.
 */
function checkoutBlocked(
  repository: MockGitRepository
): CommitCheckoutFailure | null {
  const { operation } = repository
  if (operation !== null) {
    return {
      kind: "operation-in-progress",
      operation: operation.kind,
      details: null,
    }
  }
  if (repository.workTree.conflicted.length > 0) {
    return {
      kind: "unmerged-files",
      details: null,
    }
  }
  return null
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
    await this.#clock.sleep(MOCK_CHECKOUT_LATENCY)
    const repository = this.#world.repository(path)
    const blocked = checkoutBlocked(repository)
    if (blocked !== null) {
      return fail(blocked)
    }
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
    const tracked =
      target.kind === "remote" && create === undefined
        ? repository.remoteBranch(target.remote, target.name)
        : undefined
    return succeed({
      branch: name,
      created: create !== undefined,
      update:
        tracked === undefined
          ? { kind: "unchanged" }
          : updateTracking(repository, name, tracked.tip),
    })
  }

  async checkoutCommit(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<CommitSha, CommitCheckoutFailure>> {
    await this.#clock.sleep(MOCK_CHECKOUT_LATENCY)
    const repository = this.#world.repository(path)
    const blocked = checkoutBlocked(repository)
    if (blocked !== null) {
      return fail(blocked)
    }
    if (repository.commit(sha) === undefined) {
      throw new GatewayError("not-found", {
        details: `fatal: no commit is named ${sha}`,
      })
    }
    const commit = repository.commit(sha)
    const overwritten = overwrittenBy(
      repository,
      commit === undefined ? [] : [commit]
    )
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
    const holder = this.#world.linkedWorktreeHolding(path, name)
    if (holder !== null) {
      return fail({
        kind: "checked-out-elsewhere",
        worktree: parseRepositoryPath(holder),
        details: null,
      })
    }
    if (!force && !isMerged(repository, branch.tip, branch.upstream)) {
      return fail({
        kind: "not-fully-merged",
        details: `error: the branch '${name}' is not fully merged\nhint: If you are sure you want to delete it, run 'git branch -D ${name}'`,
      })
    }
    repository.deleteLocalBranch(name)
    return succeed(name)
  }

  async rename(
    path: RepositoryPath,
    { name, newName }: RenameBranchRequest
  ): Promise<Result<BranchName, RenameBranchFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const branch = existingLocalBranch(repository, name)
    if (newName === name) {
      return succeed(newName)
    }
    if (repository.localBranch(newName) !== undefined) {
      return fail({
        kind: "branch-exists",
        details: `fatal: a branch named '${newName}' already exists`,
      })
    }
    // Git moves the branch's configuration with it: its upstream stays.
    repository.setLocalBranch({ ...branch, name: newName })
    repository.deleteLocalBranch(name)
    const { head } = repository
    if (head.kind === "branch" && head.name === name) {
      repository.setHead({ kind: "branch", name: newName })
    }
    return succeed(newName)
  }

  async setUpstream(
    path: RepositoryPath,
    { branch, upstream }: SetUpstreamRequest
  ): Promise<void> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const local = existingLocalBranch(repository, branch)
    if (
      upstream !== null &&
      repository.remoteBranch(upstream.remote, upstream.name) === undefined
    ) {
      throw new GatewayError("not-found", {
        details: `fatal: the requested upstream branch '${upstream.remote}/${upstream.name}' does not exist`,
      })
    }
    repository.setLocalBranch({
      ...local,
      upstream:
        upstream === null
          ? null
          : { remote: upstream.remote, name: upstream.name },
    })
  }

  async reset(
    path: RepositoryPath,
    { branch, target, mode }: ResetRequest
  ): Promise<Result<CommitSha, ResetFailure>> {
    await this.#clock.sleep(this.#latency)
    const repository = this.#world.repository(path)
    const { head } = repository
    const tip = repository.localBranch(branch)?.tip
    if (head.kind !== "branch" || head.name !== branch || tip === undefined) {
      return fail({ kind: "head-moved", details: null })
    }
    if (repository.operation !== null) {
      return fail({
        kind: "operation-in-progress",
        details: "error: an operation is in progress",
      })
    }
    if (repository.workTree.conflicted.length > 0) {
      return fail({
        kind: "unmerged-files",
        details: "error: you need to resolve your current index first",
      })
    }
    if (repository.commit(target) === undefined) {
      throw new GatewayError("not-found", {
        details: `fatal: no commit is named ${target}`,
      })
    }
    applyReset(repository, changesUndone(repository, tip, target), mode)
    repository.setBranchTip(branch, target)
    return succeed(target)
  }
}

/**
 * What the commits a reset takes off the branch brought in, oldest first:
 * a soft or a mixed reset leaves it in the index or the work tree.
 */
function changesUndone(
  repository: MockGitRepository,
  tip: string,
  target: string
): readonly MockChange[] {
  return repository
    .onlyIn(tip, target)
    .toReversed()
    .flatMap(({ files }) =>
      files.map(({ status, path, oldPath, diff }) => ({
        status,
        path,
        oldPath,
        diff,
      }))
    )
}

/** Where a reset leaves the changes undone, and the local ones. */
function applyReset(
  repository: MockGitRepository,
  undone: readonly MockChange[],
  mode: ResetMode
): void {
  const { workTree } = repository
  switch (mode) {
    case "soft":
      for (const change of undone) workTree.writeStaged(change)
      return
    case "mixed":
      workTree.unstageAll()
      for (const change of undone) workTree.write(change)
      return
    case "hard":
      workTree.discardTracked()
      return
    default:
      assertNever(mode)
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

/**
 * Brings the local branch `name`, just checked out, level with the remote
 * tip `remoteTip` it tracks, as src-tauri does: a fast-forward when it is
 * behind with no commit of its own, refused when the commits it would
 * bring overwrite local changes; never a merge.
 */
function updateTracking(
  repository: MockGitRepository,
  name: BranchName,
  remoteTip: string
): BranchUpdate {
  const { tip } = existingLocalBranch(repository, name)
  const { ahead, behind } = repository.divergence(tip, remoteTip)
  if (behind === 0) {
    return { kind: "unchanged" }
  }
  if (ahead > 0) {
    return { kind: "diverged", ahead, behind }
  }
  const overwritten = overwrittenBy(
    repository,
    repository.onlyIn(remoteTip, tip)
  )
  if (overwritten.length > 0) {
    return {
      kind: "fast-forward-refused",
      details: mergeOverwriteDetails(overwritten),
    }
  }
  repository.setBranchTip(name, remoteTip)
  return {
    kind: "fast-forwarded",
    from: mockSha(tip),
    to: mockSha(remoteTip),
    commits: behind,
  }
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
