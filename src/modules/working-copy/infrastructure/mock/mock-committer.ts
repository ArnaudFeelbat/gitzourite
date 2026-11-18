import type { RepositoryPath } from "@/modules/repositories"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"
import type {
  MockGitRepository,
  MockGitWorld,
} from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockCommit,
  MockFile,
  MockSignature,
} from "@/shared/infrastructure/mock/mock-git-types"
import { seededRandom, seedOf } from "@/shared/infrastructure/mock/mock-random"

import type { Committer } from "../../application/ports/committer"
import type {
  CommitFailure,
  CommitRequest,
  Committed,
  LastCommit,
} from "../../domain/commit"
import { committedFileOf, mockSha } from "./mock-changes"

/** Long enough for the running state of a commit to be seen. */
const MOCK_COMMIT_LATENCY = 300
const MOCK_READ_LATENCY = 80

/**
 * The fictional commit-msg hook refuses a message that says the work is
 * not done, so the hook's refusal can be seen with any repository.
 */
const REFUSED_WORD = /\bwip\b/i

function hookRefusal(): string {
  return [
    "commit-msg: the message says WIP; finish the work before committing it.",
    "hint: remove WIP from the message, or commit with the hook disabled.",
  ].join("\n")
}

/** Who commits on the fictional machine. */
const YOU: Omit<MockSignature, "date"> = {
  name: "Vous",
  email: "vous@example.com",
}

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
    if (
      REFUSED_WORD.test(message.summary) ||
      REFUSED_WORD.test(message.description)
    ) {
      return fail({ kind: "hook-failed", details: hookRefusal() })
    }
    const replaced = amend && head !== null ? repository.commit(head) : null
    const added = workTree.takeStaged().map(committedFileOf)
    const committer = { ...YOU, date: this.#now() }
    const parents = replaced?.parents ?? (head === null ? [] : [head])
    const commit: MockCommit = {
      sha: newSha(repository, parents, message.summary),
      parents,
      // An amend keeps who wrote the commit; only its committer changes.
      author: replaced?.author ?? committer,
      committer,
      subject: message.summary,
      body: message.description,
      files: withFiles(replaced?.files ?? [], added),
    }
    repository.addCommit(commit)
    moveHead(repository, commit.sha)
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

/** The files of an amended commit: its own, with the staged ones over them. */
function withFiles(
  kept: readonly MockFile[],
  added: readonly MockFile[]
): readonly MockFile[] {
  const replaced = new Set(added.map(({ path }) => path))
  return [...kept.filter(({ path }) => !replaced.has(path)), ...added]
}

/** A stable, well-formed id, distinct for each commit of the repository. */
function newSha(
  repository: MockGitRepository,
  parents: readonly string[],
  summary: string
): string {
  const random = seededRandom(
    seedOf(`${repository.commits.length}|${parents.join(",")}|${summary}`)
  )
  return Array.from({ length: 5 }, () =>
    Math.floor(random.next() * 2 ** 32)
      .toString(16)
      .padStart(8, "0")
  ).join("")
}

/** HEAD's branch moves to the new commit; a detached HEAD moves alone. */
function moveHead(repository: MockGitRepository, sha: string): void {
  const { head } = repository
  switch (head.kind) {
    case "branch": {
      const branch = repository.localBranch(head.name)
      repository.setLocalBranch({
        name: head.name,
        tip: sha,
        upstream: branch?.upstream ?? null,
      })
      return
    }
    case "unborn":
      repository.setLocalBranch({ name: head.branch, tip: sha, upstream: null })
      repository.setHead({ kind: "branch", name: head.branch })
      return
    case "detached":
      repository.setHead({ kind: "detached", sha })
      return
    default:
      assertNever(head)
  }
}
