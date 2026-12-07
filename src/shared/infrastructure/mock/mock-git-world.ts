import { assertNever } from "@/shared/domain"

import type {
  MockCommit,
  MockHead,
  MockLocalBranch,
  MockOperation,
  MockRemoteBranch,
  MockRemoteTag,
  MockStash,
  MockTag,
} from "./mock-git-types"
import { MockWorkTree } from "./mock-work-tree"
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

/** A remote ref's short name, `origin/feat/x`, also its sort key. */
function remoteRefName({
  remote,
  name,
}: {
  readonly remote: string
  readonly name: string
}): string {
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
  readonly #commits: MockCommit[]
  readonly #bySha: Map<string, MockCommit>
  #head: MockHead
  readonly #localBranches: Map<string, MockLocalBranch>
  // Keyed by "remote/name".
  readonly #remoteBranches: Map<string, MockRemoteBranch>
  readonly #remotes: Map<string, MockRemoteBranch>
  readonly #remoteNames: readonly string[]
  readonly #tags: Map<string, MockTag>
  // Keyed by "remote/name".
  readonly #remoteTags: Map<string, MockRemoteTag>
  #operation: MockOperation | null
  // Newest first, as `git stash list`.
  #stashes: readonly MockStash[]
  /** The index and the work tree. */
  readonly workTree: MockWorkTree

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
    this.#tags = new Map(seed.tags.map((tag) => [tag.name, tag]))
    this.#remoteTags = new Map(
      seed.remoteTags.map((tag) => [remoteRefName(tag), tag])
    )
    this.workTree = new MockWorkTree(seed.workingCopy)
    this.#operation = seed.operation
    this.#stashes = seed.stashes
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
    return this.#remoteBranches.get(remoteRefName({ remote, name }))
  }

  get tags(): readonly MockTag[] {
    return [...this.#tags.values()].sort(byName)
  }

  tag(name: string): MockTag | undefined {
    return this.#tags.get(name)
  }

  deleteTag(name: string): void {
    this.#tags.delete(name)
  }

  /** The tag `name` as the remote `remote` holds it now, if it does. */
  remoteServerTag(remote: string, name: string): MockRemoteTag | undefined {
    return this.#remoteTags.get(remoteRefName({ remote, name }))
  }

  /** Takes a tag off its remote, as a push --delete would. */
  deleteRemoteServerTag(remote: string, name: string): void {
    this.#remoteTags.delete(remoteRefName({ remote, name }))
  }

  /**
   * Brings in the tags of `remote` missing here, as a fetch does by
   * following tags: one deleted only here comes back.
   */
  followTags(remote: string): void {
    for (const tag of this.#remoteTags.values()) {
      if (tag.remote === remote && !this.#tags.has(tag.name)) {
        this.#tags.set(tag.name, { name: tag.name, target: tag.target })
      }
    }
  }

  /** The stashes, newest first: `stash@{0}` first. */
  get stashes(): readonly MockStash[] {
    return this.#stashes
  }

  stash(sha: string): MockStash | undefined {
    return this.#stashes.find((stash) => stash.sha === sha)
  }

  /** A new stash, the newest: the others' places shift by one. */
  pushStash(stash: MockStash): void {
    this.#stashes = [stash, ...this.#stashes]
  }

  dropStash(sha: string): void {
    this.#stashes = this.#stashes.filter((stash) => stash.sha !== sha)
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
    return this.#remotes.get(remoteRefName({ remote, name }))
  }

  /** The merge, squash merge or cherry-pick stopped in progress, if any. */
  get operation(): MockOperation | null {
    return this.#operation
  }

  /** Starts an operation stopped on conflicts, or ends it with null. */
  setOperation(operation: MockOperation | null): void {
    this.#operation = operation
  }

  /** A new commit, the newest of all; refs are moved separately. */
  addCommit(commit: MockCommit): void {
    this.#commits.unshift(commit)
    this.#bySha.set(commit.sha, commit)
  }

  setHead(head: MockHead): void {
    this.#head = head
  }

  setLocalBranch(branch: MockLocalBranch): void {
    this.#localBranches.set(branch.name, branch)
  }

  /** Moves the local branch `name` to `tip`, keeping its upstream. */
  setBranchTip(name: string, tip: string): void {
    const branch = this.#localBranches.get(name)
    this.#localBranches.set(name, {
      name,
      tip,
      upstream: branch?.upstream ?? null,
    })
  }

  /**
   * Moves HEAD to `sha` as a commit does: its branch moves, an unborn
   * branch is born, a detached HEAD moves alone.
   */
  advanceHead(sha: string): void {
    const head = this.#head
    switch (head.kind) {
      case "branch":
        this.setBranchTip(head.name, sha)
        return
      case "unborn":
        this.#localBranches.set(head.branch, {
          name: head.branch,
          tip: sha,
          upstream: null,
        })
        this.#head = { kind: "branch", name: head.branch }
        return
      case "detached":
        this.#head = { kind: "detached", sha }
        return
      default:
        assertNever(head)
    }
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

  /** Takes a branch off its remote, as a push --delete would. */
  deleteRemoteServerBranch(branch: MockRemoteBranch): void {
    this.#remotes.delete(remoteRefName(branch))
  }

  /**
   * A work tree linked to this repository, checking out `head`: its refs
   * and commits as they are now, and a clean working copy. What one of the
   * two changes later, the other does not see.
   */
  linkedWorktree(head: MockHead): MockGitRepository {
    return new MockGitRepository({
      commits: this.#commits,
      head,
      localBranches: this.localBranches,
      remoteBranches: this.remoteBranches,
      tags: this.tags,
      remotes: [...this.#remotes.values()],
      remoteTags: [...this.#remoteTags.values()],
      remoteNames: this.#remoteNames,
      workingCopy: { staged: [], unstaged: [], conflicted: [] },
      operation: null,
      // The stash belongs to the repository, which its work trees share;
      // the mock copies it, as it copies the refs.
      stashes: this.#stashes,
    })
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

  /**
   * The commits reachable from `tip` and not from `base`, newest first:
   * what merging `tip` into `base` brings in.
   */
  onlyIn(tip: string, base: string | null): readonly MockCommit[] {
    const fromTip = this.reachableFrom([tip])
    const fromBase = this.reachableFrom(base === null ? [] : [base])
    return this.#commits.filter(
      ({ sha }) => fromTip.has(sha) && !fromBase.has(sha)
    )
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
  /** The paths of the work trees linked to each repository, by its name. */
  readonly #linked = new Map<string, string[]>()
  readonly #watchers = new Map<string, Set<() => void>>()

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

  /**
   * Makes the repository at `worktree` a work tree linked to the one at
   * `source`, checking out `head`, as `git worktree add` would.
   */
  addWorktree(source: string, worktree: string, head: MockHead): void {
    this.#repositories.set(
      repositoryNameOf(worktree),
      this.repository(source).linkedWorktree(head)
    )
    const name = repositoryNameOf(source)
    this.#linked.set(name, [...(this.#linked.get(name) ?? []), worktree])
  }

  /**
   * Forgets the work tree at `worktree`, linked to the repository at
   * `source`, as `git worktree remove` would: its branch stays in the
   * source.
   */
  removeWorktree(source: string, worktree: string): void {
    this.#repositories.delete(repositoryNameOf(worktree))
    const name = repositoryNameOf(source)
    this.#linked.set(
      name,
      (this.#linked.get(name) ?? []).filter((linked) => linked !== worktree)
    )
  }

  /**
   * The path of the work tree linked to the repository at `source` that
   * checks out `branch`, or null when none does.
   */
  linkedWorktreeHolding(source: string, branch: string): string | null {
    const linked = this.#linked.get(repositoryNameOf(source)) ?? []
    return (
      linked.find((worktree) => {
        const { head } = this.repository(worktree)
        return head.kind === "branch" && head.name === branch
      }) ?? null
    )
  }

  /**
   * Calls `listener` each time the repository at `path` is changed outside
   * the app, until the returned function is called.
   */
  watch(path: string, listener: () => void): () => void {
    const name = repositoryNameOf(path)
    const listeners = this.#watchers.get(name) ?? new Set<() => void>()
    // Each subscription is its own entry, even for one listener twice.
    const subscription = () => {
      listener()
    }
    listeners.add(subscription)
    this.#watchers.set(name, listeners)
    return () => {
      listeners.delete(subscription)
    }
  }

  /**
   * What a file watcher would see once something outside the app (an
   * editor, a terminal) changed the repository at `path`.
   */
  changedOutside(path: string): void {
    for (const listener of this.#watchers.get(repositoryNameOf(path)) ?? []) {
      listener()
    }
  }
}
