import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"

import type { CommitInspector } from "../../application/ports/commit-inspector"
import type { CommitSha } from "../../domain/commit"
import type { CommitDetail } from "../../domain/commit-detail"
import type { DiffRequest, FileDiff } from "../../domain/file-diff"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { MOCK_UNREADABLE_FILE } from "@/shared/infrastructure/mock/mock-seed"

import { mockCommitOf, type MockCommit } from "./mock-history"

export interface MockInspectorLatency {
  readonly detail: number
  readonly diff: number
}

export const MOCK_INSPECTOR_LATENCY: MockInspectorLatency = {
  detail: 150,
  diff: 200,
}

/** The fictional repositories' commits, looked at closely. */
export class MockCommitInspector implements CommitInspector {
  readonly #world: MockGitWorld
  readonly #clock: MockClock
  readonly #latency: MockInspectorLatency

  constructor(
    world: MockGitWorld,
    clock: MockClock,
    latency = MOCK_INSPECTOR_LATENCY
  ) {
    this.#world = world
    this.#clock = clock
    this.#latency = latency
  }

  async detail(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<CommitDetail> {
    await this.#clock.sleep(this.#latency.detail)
    const commit = this.#findCommit(repository, sha)
    return {
      sha: commit.sha,
      parents: commit.parents,
      author: commit.author,
      committer: commit.committer,
      message:
        commit.body === ""
          ? commit.subject
          : `${commit.subject}\n\n${commit.body}`,
      files: commit.files.map(
        ({ status, path, oldPath, additions, deletions }) => ({
          status,
          path,
          oldPath,
          additions,
          deletions,
        })
      ),
    }
  }

  async fileDiff(
    repository: RepositoryPath,
    { sha, path }: DiffRequest
  ): Promise<FileDiff> {
    await this.#clock.sleep(this.#latency.diff)
    if (path === MOCK_UNREADABLE_FILE) {
      throw new GatewayError("failed", {
        details: `fatal: unable to read blob for '${path}' (simulated)`,
      })
    }
    const file = this.#findCommit(repository, sha).files.find(
      (changed) => changed.path === path
    )
    // Git diffs a path the commit did not change into nothing.
    return file?.diff ?? { kind: "text", hunks: [], truncated: false }
  }

  #findCommit(repository: RepositoryPath, sha: CommitSha): MockCommit {
    const commit = mockCommitOf(this.#world.repository(repository), sha)
    if (commit === null) {
      throw new GatewayError("not-found", {
        details: `fatal: bad object ${sha}`,
      })
    }
    return commit
  }
}
