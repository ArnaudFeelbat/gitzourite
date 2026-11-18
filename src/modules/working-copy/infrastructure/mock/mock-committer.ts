import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  committedFileOf,
  freshSha,
  hookRefusal,
  MOCK_YOU,
  refusedByHook,
  withFiles,
} from "@/shared/infrastructure/mock/mock-commits"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"

import type { Committer } from "../../application/ports/committer"
import type {
  CommitFailure,
  CommitRequest,
  Committed,
  LastCommit,
} from "../../domain/commit"
import { mockSha } from "./mock-changes"

/** Long enough for the running state of a commit to be seen. */
const MOCK_COMMIT_LATENCY = 300
const MOCK_READ_LATENCY = 80

/** Commits in the shared world, moving HEAD's branch as git does. */
export class MockCommitter implements Committer {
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

  async commit(
    path: RepositoryPath,
    { message, amend }: CommitRequest
  ): Promise<Result<Committed, CommitFailure>> {
    await this.#clock.sleep(MOCK_COMMIT_LATENCY)
    const repository = this.#world.repository(path)
    const { workTree } = repository
    const head = repository.headSha
    if (workTree.conflicted.length > 0) {
      return fail({ kind: "unmerged-files" })
    }
    if (amend && head === null) {
      return fail({ kind: "nothing-to-amend" })
    }
    if (!amend && workTree.staged.length === 0) {
      return fail({ kind: "nothing-to-commit" })
    }
    if (refusedByHook(message.summary, message.description)) {
      return fail({ kind: "hook-failed", details: hookRefusal() })
    }
    const replaced = amend && head !== null ? repository.commit(head) : null
    const added = workTree.takeStaged().map(committedFileOf)
    const committer = { ...MOCK_YOU, date: this.#now() }
    const parents = replaced?.parents ?? (head === null ? [] : [head])
    const commit: MockCommit = {
      sha: freshSha(repository.commits.length, parents, message.summary),
      parents,
      // An amend keeps who wrote the commit; only its committer changes.
      author: replaced?.author ?? committer,
      committer,
      subject: message.summary,
      body: message.description,
      files: withFiles(replaced?.files ?? [], added),
    }
    repository.addCommit(commit)
    repository.advanceHead(commit.sha)
    return succeed({ sha: mockSha(commit.sha) })
  }

  async lastCommit(path: RepositoryPath): Promise<LastCommit | null> {
    await this.#clock.sleep(MOCK_READ_LATENCY)
    const repository = this.#world.repository(path)
    const head = repository.headSha
    const commit = head === null ? undefined : repository.commit(head)
    if (head === null || commit === undefined) {
      return null
    }
    return {
      sha: mockSha(head),
      message:
        commit.body === ""
          ? commit.subject
          : `${commit.subject}\n\n${commit.body}`,
      pushed: repository.remoteBranches.some(({ tip }) =>
        repository.isAncestor(head, tip)
      ),
    }
  }
}
