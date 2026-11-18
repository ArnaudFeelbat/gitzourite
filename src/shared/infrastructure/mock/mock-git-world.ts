import { assertNever } from "@/shared/domain"

import type {
  MockCommit,
  MockHead,
  MockLocalBranch,
  MockRemoteBranch,
  MockTag,
} from "./mock-git-types"
import {
  mockSeedNamed,
  repositoryNameOf,
  type MockRepositorySeed,
} from "./mock-seed"

/** How far a branch has moved from another: git's `rev-list --count`. */
export interface MockDivergence {
  readonly ahead: number
  readonly behind: number
}

function byName<Ref extends { readonly name: string }>(
  left: Ref,
  right: Ref
): number {
  return left.name < right.name ? -1 : left.name > right.name ? 1 : 0
}

/** A remote branch's short name, `origin/feat/x`, also its sort key. */
function remoteRefName({ remote, name }: MockRemoteBranch): string {
  return `${remote}/${name}`
}

function byRemoteRefName(
  left: MockRemoteBranch,
  right: MockRemoteBranch
): number {
  return byName({ name: remoteRefName(left) }, { name: remoteRefName(right) })
}

/**
 * One fictional repository as it is now, and what its remotes hold. Every
 * module's mock reads and changes the same one through its world, so a
 * branch created by one shows in the others. Lists come in refname order,
 * as `git for-each-ref` gives them.
 */
export class MockGitRepository {
  readonly #commits: readonly MockCommit[]
  readonly #bySha: Map<string, MockCommit>
  #head: MockHead
  readonly #localBranches: Map<string, MockLocalBranch>
  // Keyed by "remote/name".
  readonly #remoteBranches: Map<string, MockRemoteBranch>
  readonly #remotes: Map<string, MockRemoteBranch>
  readonly #remoteNames: readonly string[]
  readonly #tags: readonly MockTag[]

  constructor(seed: MockRepositorySeed) {
    this.#commits = [...seed.commits]
    this.#bySha = new Map(seed.commits.map((commit) => [commit.sha, commit]))
    this.#head = seed.head
    this.#localBranches = new Map(
      seed.localBranches.map((branch) => [branch.name, branch])
    )
    this.#remoteBranches = new Map(
      seed.remoteBranches.map((branch) => [remoteRefName(branch), branch])
    )
    this.#remotes = new Map(
      seed.remotes.map((branch) => [remoteRefName(branch), branch])
    )
    this.#remoteNames = seed.remoteNames
    this.#tags = [...seed.tags].sort(byName)
  }

  /** Every commit the repository holds, newest first. */
  get commits(): readonly MockCommit[] {
    return this.#commits
  }

  commit(sha: string): MockCommit | undefined {
    return this.#bySha.get(sha)
  }

  get head(): MockHead {
    return this.#head
  }

  /** The commit HEAD resolves to, or null on an unborn branch. */
  get headSha(): string | null {
    switch (this.#head.kind) {
      case "branch":
        return this.#localBranches.get(this.#head.name)?.tip ?? null
      case "detached":
        return this.#head.sha
      case "unborn":
        return null
      default:
        return assertNever(this.#head)
    }
  }

  get localBranches(): readonly MockLocalBranch[] {
    return [...this.#localBranches.values()].sort(byName)
  }

  localBranch(name: string): MockLocalBranch | undefined {
    return this.#localBranches.get(name)
  }

  get remoteBranches(): readonly MockRemoteBranch[] {
    return [...this.#remoteBranches.values()].sort(byRemoteRefName)
  }

  remoteBranch(remote: string, name: string): MockRemoteBranch | undefined {
    return this.#remoteBranches.get(remoteRefName({ remote, name, tip: "" }))
  }

  get tags(): readonly MockTag[] {
    return this.#tags
  }

  get remoteNames(): readonly string[] {
    return this.#remoteNames
  }

  /** What the remote `remote` holds now, as a fetch would see it. */
  remoteServerBranches(remote: string): readonly MockRemoteBranch[] {
    return [...this.#remotes.values()]
      .filter((branch) => branch.remote === remote)
      .sort(byRemoteRefName)
  }

  remoteServerBranch(
    remote: string,
    name: string
  ): MockRemoteBranch | undefined {
    return this.#remotes.get(remoteRefName({ remote, name, tip: "" }))
  }

  setHead(head: MockHead): void {
    this.#head = head
  }

  setLocalBranch(branch: MockLocalBranch): void {
    this.#localBranches.set(branch.name, branch)
  }

  deleteLocalBranch(name: string): void {
    this.#localBranches.delete(name)
  }

  setRemoteBranch(branch: MockRemoteBranch): void {
    this.#remoteBranches.set(remoteRefName(branch), branch)
  }

  deleteRemoteBranch(branch: MockRemoteBranch): void {
    this.#remoteBranches.delete(remoteRefName(branch))
  }

  /** Changes what a remote holds, as a push or another person would. */
  setRemoteServerBranch(branch: MockRemoteBranch): void {
    this.#remotes.set(remoteRefName(branch), branch)
  }

  /** The commits reachable from `tips`, their own included. */
  reachableFrom(tips: Iterable<string>): ReadonlySet<string> {
    const reachable = new Set<string>()
    const pending = [...tips]
    for (let sha = pending.pop(); sha !== undefined; sha = pending.pop()) {
      if (!reachable.has(sha)) {
        reachable.add(sha)
        pending.push(...(this.#bySha.get(sha)?.parents ?? []))
      }
    }
    return reachable
  }

  /** Whether `ancestor` is `descendant` or one of its ancestors. */
  isAncestor(ancestor: string, descendant: string): boolean {
    return this.reachableFrom([descendant]).has(ancestor)
  }

  /** The commits `tip` has that `base` lacks, and the other way round. */
  divergence(tip: string, base: string): MockDivergence {
    const fromTip = this.reachableFrom([tip])
    const fromBase = this.reachableFrom([base])
    const only = (mine: ReadonlySet<string>, theirs: ReadonlySet<string>) =>
      [...mine].filter((sha) => !theirs.has(sha)).length
    return { ahead: only(fromTip, fromBase), behind: only(fromBase, fromTip) }
  }
}

/**
 * The fictional machine's repositories, by folder name, each built from its
 * seed on first use. One world per container: what one test changes, the
 * next never sees.
 */
export class MockGitWorld {
  readonly #repositories = new Map<string, MockGitRepository>()

  /** The fictional repository at `path`, chosen by its folder name. */
  repository(path: string): MockGitRepository {
    const name = repositoryNameOf(path)
    const existing = this.#repositories.get(name)
    if (existing !== undefined) {
      return existing
    }
    const repository = new MockGitRepository(mockSeedNamed(name))
    this.#repositories.set(name, repository)
    return repository
  }
}
