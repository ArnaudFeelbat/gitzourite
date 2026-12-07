import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import { MOCK_YOU } from "@/shared/infrastructure/mock/mock-commits"
import type {
  MockCommit as WorldCommit,
  MockHead,
  MockStash,
} from "@/shared/infrastructure/mock/mock-git-types"
import { assertNever } from "@/shared/domain"

import {
  parseCommitSha,
  type CommitSha,
  type CommitSummary,
} from "../../domain/commit"
import type { ChangedFile } from "../../domain/commit-detail"
import type { FileDiff } from "../../domain/file-diff"
import type { GitRef, HistoryHead, RepositoryRefs } from "../../domain/refs"

/** A file a mock commit changed, with the diff it shows. */
export interface MockFile extends ChangedFile {
  readonly diff: FileDiff
}

export interface MockCommit extends CommitSummary {
  /** The message after the summary; empty for a one-line message. */
  readonly body: string
  readonly files: readonly MockFile[]
}

/** A fictional repository as the history reads it. */
export interface MockHistory {
  readonly commits: readonly MockCommit[]
  readonly refs: RepositoryRefs
  /** Its stashes as rows, newest first. */
  readonly stashes: readonly CommitSummary[]
}

/** A world's sha, which the world makes well-formed. */
export function mockSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) {
    throw new Error(`The mock world made a malformed sha: ${text}`)
  }
  return sha
}

function commitOf(commit: WorldCommit): MockCommit {
  return {
    ...commit,
    sha: mockSha(commit.sha),
    parents: commit.parents.map(mockSha),
    kind: "commit",
  }
}

/** A stash as a row of the history: on its base alone, its message as subject. */
function stashRowOf({ sha, base, message, date }: MockStash): CommitSummary {
  const signature = { ...MOCK_YOU, date }
  return {
    sha: mockSha(sha),
    parents: [mockSha(base)],
    author: signature,
    committer: signature,
    subject: message,
    kind: "stash",
  }
}

function headOf(head: MockHead, sha: string | null): HistoryHead {
  switch (head.kind) {
    case "branch":
      return sha === null
        ? { kind: "unborn", branch: head.name }
        : { kind: "branch", name: head.name, sha: mockSha(sha) }
    case "detached":
      return { kind: "detached", sha: mockSha(head.sha) }
    case "unborn":
      return head
    default:
      return assertNever(head)
  }
}

/** HEAD, then the branches and tags in refname order, as Rust reads them. */
export function refsOf(repository: MockGitRepository): RepositoryRefs {
  const refs: GitRef[] = [
    ...repository.localBranches.map(({ name, tip, upstream }): GitRef => ({
      kind: "local-branch",
      name,
      target: mockSha(tip),
      // As Rust: an upstream whose remote branch is gone counts as none.
      upstream:
        upstream !== null &&
        repository.remoteBranch(upstream.remote, upstream.name) !== undefined
          ? upstream
          : null,
    })),
    ...repository.remoteBranches.map(({ remote, name, tip }): GitRef => ({
      kind: "remote-branch",
      name: `${remote}/${name}`,
      target: mockSha(tip),
      remote,
      branch: name,
    })),
    ...repository.tags.map(({ name, target }): GitRef => ({
      kind: "tag",
      name,
      target: mockSha(target),
    })),
  ]
  return { head: headOf(repository.head, repository.headSha), refs }
}

/** The commit `sha` of the repository, in the history's words. */
export function mockCommitOf(
  repository: MockGitRepository,
  sha: CommitSha
): MockCommit | null {
  const commit = repository.commit(sha)
  return commit === undefined ? null : commitOf(commit)
}

/** Every commit of the repository, newest first, its refs and its stashes. */
export function historyOf(repository: MockGitRepository): MockHistory {
  return {
    commits: repository.commits.map(commitOf),
    refs: refsOf(repository),
    stashes: repository.stashes.map(stashRowOf),
  }
}
