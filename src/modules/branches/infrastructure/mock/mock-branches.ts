import { parseCommitSha, type CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockLocalBranch,
  MockRemoteBranch,
} from "@/shared/infrastructure/mock/mock-git-types"

import type {
  BranchList,
  LocalBranch,
  RemoteBranch,
  Upstream,
} from "../../domain/branch"
import { parseBranchName, type BranchName } from "../../domain/branch-name"

/**
 * A branch whose name holds this word cannot be switched to: local changes
 * would be overwritten, so that refusal can be tried in `pnpm dev`, as a
 * clone URL holding "prive" fails.
 */
export const MOCK_OVERWRITE_WORD = "conflit"

/** Every fetch and push of this fictional repository finds no network. */
export const MOCK_OFFLINE_REPOSITORY = "lanterne"

/** A world's sha, which the world makes well-formed. */
export function mockSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) {
    throw new Error(`The mock world made a malformed sha: ${text}`)
  }
  return sha
}

/** A world's branch name, which git accepted when the world was seeded. */
export function mockBranchName(text: string): BranchName {
  const name = parseBranchName(text)
  if (name === null) {
    throw new Error(`The mock world holds a malformed branch name: ${text}`)
  }
  return name
}

function upstreamOf(
  repository: MockGitRepository,
  branch: MockLocalBranch
): Upstream | null {
  const { upstream } = branch
  if (upstream === null) {
    return null
  }
  const tracked = repository.remoteBranch(upstream.remote, upstream.name)
  return {
    remote: upstream.remote,
    name: mockBranchName(upstream.name),
    state:
      tracked === undefined
        ? { kind: "gone" }
        : {
            kind: "tracking",
            ...repository.divergence(branch.tip, tracked.tip),
          },
  }
}

function remoteBranchOf({ remote, name, tip }: MockRemoteBranch): RemoteBranch {
  return { remote, name: mockBranchName(name), tip: mockSha(tip) }
}

/** The repository's branches, as Rust lists them. */
export function branchListOf(repository: MockGitRepository): BranchList {
  const { head } = repository
  return {
    local: repository.localBranches.map((branch): LocalBranch => ({
      name: mockBranchName(branch.name),
      tip: mockSha(branch.tip),
      isHead: head.kind === "branch" && head.name === branch.name,
      upstream: upstreamOf(repository, branch),
    })),
    remote: repository.remoteBranches.map(remoteBranchOf),
  }
}

/** The local branch `name`, or the not-found git answers for a stale list. */
export function existingLocalBranch(
  repository: MockGitRepository,
  name: BranchName
): MockLocalBranch {
  const branch = repository.localBranch(name)
  if (branch === undefined) {
    throw new GatewayError("not-found", {
      details: `error: branch '${name}' not found`,
    })
  }
  return branch
}

/** Whether every network command of this repository fails. */
export function isOffline(path: RepositoryPath): boolean {
  return path.endsWith(`/${MOCK_OFFLINE_REPOSITORY}`)
}

export function offlineDetails(remote: string): string {
  return `fatal: unable to access 'https://github.com/vous/${remote}.git/': Could not resolve host: github.com`
}
