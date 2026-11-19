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
import type {
  RewordFailure,
  RewordRequest,
  RewordTarget,
  RewriteRefusal,
  Rewritten,
} from "../../domain/rewriting"
import {
  existingCommit,
  mockSha,
  requireHead,
  requireIdle,
} from "./mock-integration"

/** Long enough for the running state of a rewrite to be seen. */
const MOCK_REWRITE_LATENCY = 400

/** The commit's whole message, as `git log --format=%B` prints it. */
function wholeMessage({ subject, body }: MockCommit): string {
  return body === "" ? subject : `${subject}\n\n${body}`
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
 * Rewrites history in the shared world as src-tauri/src/git/rewriting.rs
 * does: the commits from the one reworded up to HEAD become new commits
 * with the same files and authors, committed by you now; the branch moves
 * to the last one, and the old commits stay in the world, unreachable.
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

  async rewordTarget(
    path: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<RewordTarget, RewriteRefusal>> {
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
}
