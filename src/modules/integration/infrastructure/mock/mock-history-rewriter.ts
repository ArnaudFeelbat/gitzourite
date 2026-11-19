import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { freshSha, MOCK_YOU } from "@/shared/infrastructure/mock/mock-commits"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockCommit,
  MockMessage,
} from "@/shared/infrastructure/mock/mock-git-types"

import type { HistoryRewriter } from "../../application/ports/history-rewriter"
import type { IntegrationOutcome } from "../../domain/outcome"
import type {
  RebaseFailure,
  RewordFailure,
  RewordRequest,
  RewriteTarget,
  RewriteRefusal,
  RewriteRequest,
  Rewritten,
} from "../../domain/rewriting"
import {
  copyOnHead,
  done,
  existingCommit,
  MOCK_CONFLICTING_FILE,
  mockSha,
  requireHead,
  requireIdle,
  stop,
  trackedChanges,
} from "./mock-integration"

/** Long enough for the running state of a rewrite to be seen. */
const MOCK_REWRITE_LATENCY = 400

/** The commit's whole message, as `git log --format=%B` prints it. */
function wholeMessage({ subject, body }: MockCommit): string {
  return body === "" ? subject : `${subject}\n\n${body}`
}

/** Refuses tracked files with changes, as a rebase here does. */
function requireCleanTree(
  repository: MockGitRepository
): Result<
  null,
  { readonly kind: "dirty-working-tree"; readonly details: string }
> {
  const paths = trackedChanges(repository)
  return paths.length === 0
    ? succeed(null)
    : fail({ kind: "dirty-working-tree", details: paths.join("\n") })
}

/**
 * The commits from HEAD down to `sha` on HEAD's first-parent line, HEAD
 * first, or why they cannot be rewritten, as src-tauri/src/git/rewriting.rs
 * decides it.
 */
function rewritableLine(
  repository: MockGitRepository,
  sha: string
): Result<readonly MockCommit[], RewriteRefusal> {
  if (repository.head.kind === "detached") {
    return fail({ kind: "detached-head", details: null })
  }
  const head = requireHead(repository)
  const idle = requireIdle(repository)
  if (!idle.ok) {
    return idle
  }
  const line: MockCommit[] = []
  let merge = false
  for (
    let commit = repository.commit(head);
    commit !== undefined;
    commit = repository.commit(commit.parents[0] ?? "")
  ) {
    merge ||= commit.parents.length > 1
    line.push(commit)
    if (commit.sha === sha) {
      return merge
        ? fail({ kind: "merge-in-range", details: null })
        : succeed(line)
    }
  }
  return fail({ kind: "not-on-branch", details: null })
}

/**
 * Where replaying `commit` without, or before, `other` stops: on
 * `MOCK_CONFLICTING_FILE` when both change it. Two commits changing any
 * other file in common replay cleanly, so the seeded history, whose
 * commits often share a file, can be rewritten in `pnpm dev`.
 */
function conflictingPaths(
  commit: MockCommit,
  other: MockCommit
): readonly string[] {
  const changes = ({ files }: MockCommit) =>
    files.some(({ path }) => path === MOCK_CONFLICTING_FILE)
  return changes(commit) && changes(other) ? [MOCK_CONFLICTING_FILE] : []
}

/** A commit of the branch to drop or move, and the line from HEAD to it. */
interface Rebasable {
  readonly commit: MockCommit
  /** HEAD first, down to the commit. */
  readonly line: readonly MockCommit[]
}

/**
 * Rewrites history in the shared world as src-tauri/src/git/rewriting.rs
 * and src-tauri/src/git/rebasing.rs do: the commits from the one reworded up to HEAD become new commits
 * with the same files and authors, committed by you now; the branch moves
 * to the last one, and the old commits stay in the world, unreachable.
 * Dropping or moving a commit replays the commits after it in the same
 * way, and stops, as a rebase in progress, on the first one that changes
 * `MOCK_CONFLICTING_FILE` when the dropped commit, or the parent the moved
 * one goes below, changes it too.
 */
export class MockHistoryRewriter implements HistoryRewriter {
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

  async rewriteTarget(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<RewriteTarget, RewriteRefusal>> {
    await this.#clock.sleep(MOCK_REWRITE_LATENCY)
    const repository = this.#world.repository(path)
    const commit = existingCommit(repository, sha)
    const line = rewritableLine(repository, commit.sha)
    if (!line.ok) {
      return line
    }
    return succeed({
      message: wholeMessage(commit),
      pushed: repository.remoteBranches.some(({ tip }) =>
        repository.isAncestor(commit.sha, tip)
      ),
    })
  }

  async reword(
    path: RepositoryPath,
    { branch, commit: sha, message }: RewordRequest
  ): Promise<Result<Rewritten, RewordFailure>> {
    await this.#clock.sleep(MOCK_REWRITE_LATENCY)
    const repository = this.#world.repository(path)
    const { head } = repository
    if (head.kind !== "branch" || head.name !== branch) {
      return fail({ kind: "head-moved", details: null })
    }
    const commit = existingCommit(repository, sha)
    const line = rewritableLine(repository, commit.sha)
    if (!line.ok) {
      return line
    }
    const committer = { ...MOCK_YOU, date: this.#now() }
    const edited: MockMessage = {
      subject: message.summary,
      body: message.description,
    }
    let parent: string | null = null
    for (const original of [...line.value].reverse()) {
      const parents = parent === null ? original.parents : [parent]
      const { subject, body } = original.sha === commit.sha ? edited : original
      const rewritten: MockCommit = {
        ...original,
        sha: freshSha(repository.commits.length, parents, subject),
        parents,
        committer,
        subject,
        body,
      }
      repository.addCommit(rewritten)
      parent = rewritten.sha
    }
    if (parent === null) {
      throw new Error("The mock rewrote no commit")
    }
    repository.setBranchTip(branch, parent)
    return succeed({ head: mockSha(parent) })
  }

  async drop(
    path: RepositoryPath,
    request: RewriteRequest
  ): Promise<Result<IntegrationOutcome, RebaseFailure>> {
    await this.#clock.sleep(MOCK_REWRITE_LATENCY)
    const repository = this.#world.repository(path)
    const rebasable = this.#rebasable(repository, request)
    if (!rebasable.ok) {
      return rebasable
    }
    const { commit, line } = rebasable.value
    const [parent] = commit.parents
    if (parent === undefined) {
      return fail({ kind: "root-commit", details: null })
    }
    const clean = requireCleanTree(repository)
    if (!clean.ok) {
      return clean
    }
    const after = line.slice(0, -1).reverse()
    return succeed(
      this.#replay(repository, request.branch, parent, after, (replayed) =>
        conflictingPaths(replayed, commit)
      )
    )
  }

  async moveDown(
    path: RepositoryPath,
    request: RewriteRequest
  ): Promise<Result<IntegrationOutcome, RebaseFailure>> {
    await this.#clock.sleep(MOCK_REWRITE_LATENCY)
    const repository = this.#world.repository(path)
    const rebasable = this.#rebasable(repository, request)
    if (!rebasable.ok) {
      return rebasable
    }
    const { commit, line } = rebasable.value
    const parent = repository.commit(commit.parents[0] ?? "")
    if (parent === undefined) {
      return fail({ kind: "root-commit", details: null })
    }
    const [base, ...others] = parent.parents
    if (base === undefined) {
      return fail({ kind: "root-commit", details: null })
    }
    if (others.length > 0) {
      return fail({ kind: "merge-in-range", details: null })
    }
    const clean = requireCleanTree(repository)
    if (!clean.ok) {
      return clean
    }
    const order = [commit, parent, ...line.slice(0, -1).reverse()]
    return succeed(
      this.#replay(repository, request.branch, base, order, (replayed) =>
        replayed.sha === commit.sha ? conflictingPaths(commit, parent) : []
      )
    )
  }

  /** The commit and its line, when the branch the person saw may drop or move it. */
  #rebasable(
    repository: MockGitRepository,
    { branch, commit: sha }: RewriteRequest
  ): Result<Rebasable, RebaseFailure> {
    const { head } = repository
    if (head.kind !== "branch" || head.name !== branch) {
      return fail({ kind: "head-moved", details: null })
    }
    const commit = existingCommit(repository, sha)
    const line = rewritableLine(repository, commit.sha)
    return line.ok ? succeed({ commit, line: line.value }) : line
  }

  /**
   * Puts `branch` on `base`, then copies `commits` onto it, oldest first;
   * the first whose `conflicts` are not empty stops the rebase on them.
   */
  #replay(
    repository: MockGitRepository,
    branch: string,
    base: string,
    commits: readonly MockCommit[],
    conflicts: (commit: MockCommit) => readonly string[]
  ): IntegrationOutcome {
    const originalTip = requireHead(repository)
    const now = this.#now()
    repository.setBranchTip(branch, base)
    for (const [index, commit] of commits.entries()) {
      const paths = conflicts(commit)
      if (paths.length > 0) {
        return stop(
          repository,
          {
            kind: "rebase",
            branch,
            originalTip,
            current: commit.sha,
            remaining: commits.slice(index + 1).map(({ sha }) => sha),
          },
          paths.map((conflicted) => ({
            path: conflicted,
            kind: "both-modified",
          }))
        )
      }
      copyOnHead(repository, commit, false, [], now)
    }
    return done(repository)
  }
}
