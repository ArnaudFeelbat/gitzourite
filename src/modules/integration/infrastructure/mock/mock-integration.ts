import { parseCommitSha, type CommitSha } from "@/modules/history"
import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  committedFileOf,
  freshSha,
  MOCK_YOU,
  withFiles,
} from "@/shared/infrastructure/mock/mock-commits"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockCommit,
  MockConflict,
  MockFile,
  MockMessage,
} from "@/shared/infrastructure/mock/mock-git-types"

import { chronologicalOrder } from "../../domain/cherry-pick"
import type { Conflict } from "../../domain/operation"
import type { IntegrationOutcome } from "../../domain/outcome"

/**
 * Merging a branch whose name holds this word stops on conflicts, so they
 * can be tried in `pnpm dev`, as a clone URL holding "prive" fails.
 */
export const MOCK_CONFLICT_WORD = "conflit"

/** What a merge of a "conflit" branch leaves unmerged. */
export const MOCK_MERGE_CONFLICTS: readonly MockConflict[] = [
  { path: "package.json", kind: "both-modified" },
  { path: "src/app/app-layout.tsx", kind: "both-modified" },
]

/**
 * Cherry-picking a commit that changes this file stops on it, and so does
 * replaying one over another that changes it too.
 */
export const MOCK_CONFLICTING_FILE = "package.json"

/**
 * The end of the subjects of `origin/feat/export-pdf`'s commits ("Refine
 * the export"), which stop on `MOCK_CONFLICTING_FILE` too: the commits
 * that change it are out of reach of the graph, and these are not.
 */
const MOCK_CONFLICTING_SUBJECT_END = " the export"

/** Whether cherry-picking `commit` stops on a conflict. */
export function stopsWhenPicked({ files, subject }: MockCommit): boolean {
  return (
    subject.endsWith(MOCK_CONFLICTING_SUBJECT_END) ||
    files.some(({ path }) => path === MOCK_CONFLICTING_FILE)
  )
}

/** A world's sha, which the world makes well-formed. */
export function mockSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) {
    throw new Error(`The mock world made a malformed sha: ${text}`)
  }
  return sha
}

function conflictsOf(repository: MockGitRepository): readonly Conflict[] {
  return repository.workTree.conflicted.map(({ path, kind }) => ({
    path,
    kind,
  }))
}

/** HEAD's commit, or the failure git answers on a branch with none. */
export function requireHead(repository: MockGitRepository): string {
  const head = repository.headSha
  if (head === null) {
    throw new GatewayError("failed", {
      details: "fatal: ambiguous argument 'HEAD': unknown revision",
    })
  }
  return head
}

/** What refuses to start anything on top of an operation or unmerged files. */
type Busy =
  | { readonly kind: "operation-in-progress"; readonly details: string }
  | { readonly kind: "unmerged-files"; readonly details: string }

/** Refuses an operation in progress, or unmerged files left without one. */
export function requireIdle(repository: MockGitRepository): Result<null, Busy> {
  const { operation } = repository
  if (operation !== null) {
    return fail({
      kind: "operation-in-progress",
      details: `error: a ${operation.kind} is in progress\nhint: continue or abort it first.`,
    })
  }
  if (repository.workTree.conflicted.length > 0) {
    return fail({
      kind: "unmerged-files",
      details:
        "error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then mark them resolved.",
    })
  }
  return succeed(null)
}

/**
 * The tracked files with changes, staged or not, which the mock counts as
 * in the way of any merge, pull, cherry-pick, revert or rebase; untracked
 * files are not.
 */
export function trackedChanges(
  repository: MockGitRepository
): readonly string[] {
  const { staged, unstaged } = repository.workTree
  return [
    ...new Set(
      [...staged, ...unstaged]
        .filter(({ status }) => status !== "untracked")
        .map(({ path }) => path)
    ),
  ].sort()
}

/** Refuses local changes `action` would overwrite, listed as git does. */
export function requireClean(
  repository: MockGitRepository,
  action: string
): Result<
  null,
  { readonly kind: "would-overwrite"; readonly details: string }
> {
  const paths = trackedChanges(repository)
  if (paths.length === 0) {
    return succeed(null)
  }
  return fail({
    kind: "would-overwrite",
    details: [
      `error: Your local changes to the following files would be overwritten by ${action}:`,
      ...paths.map((path) => `\t${path}`),
      `Please commit your changes or stash them before you ${action}.`,
      "Aborting",
    ].join("\n"),
  })
}

export function notFastForward(): {
  readonly kind: "not-fast-forward"
  readonly details: string
} {
  return {
    kind: "not-fast-forward",
    details:
      "hint: Diverging branches can't be fast-forwarded, you need to either merge or rebase.\nfatal: Not possible to fast-forward, aborting.",
  }
}

/** Done, at HEAD. */
export function done(repository: MockGitRepository): IntegrationOutcome {
  return { kind: "done", head: mockSha(requireHead(repository)) }
}

/** Stops on `conflicts`, `operation` in progress until continued or aborted. */
export function stop(
  repository: MockGitRepository,
  operation: NonNullable<MockGitRepository["operation"]>,
  conflicts: readonly MockConflict[]
): IntegrationOutcome {
  repository.setOperation(operation)
  repository.workTree.setConflicts(conflicts)
  return { kind: "conflicted", conflicts: conflictsOf(repository) }
}

/** What `commits` changed, each file once, as of the newest that did. */
export function filesBroughtBy(
  commits: readonly MockCommit[]
): readonly MockFile[] {
  // Newest first: the first change of a path is its last.
  const byPath = new Map<string, MockFile>()
  for (const commit of commits) {
    for (const file of commit.files) {
      if (!byPath.has(file.path)) {
        byPath.set(file.path, file)
      }
    }
  }
  return [...byPath.values()]
}

/** The staged changes, taken by a commit as its files. */
export function takeStagedFiles(
  repository: MockGitRepository
): readonly MockFile[] {
  return repository.workTree.takeStaged().map(committedFileOf)
}

/** A commit made now on top of HEAD, HEAD moved to it. */
export function commitOnHead(
  repository: MockGitRepository,
  commit: {
    readonly otherParents?: readonly string[]
    readonly message: MockMessage
    readonly files: readonly MockFile[]
    readonly author?: MockCommit["author"]
  },
  now: Date
): IntegrationOutcome {
  const parents = [requireHead(repository), ...(commit.otherParents ?? [])]
  const committer = { ...MOCK_YOU, date: now }
  const sha = freshSha(
    repository.commits.length,
    parents,
    commit.message.subject
  )
  repository.addCommit({
    sha,
    parents,
    author: commit.author ?? committer,
    committer,
    subject: commit.message.subject,
    body: commit.message.body,
    files: commit.files,
  })
  repository.advanceHead(sha)
  return done(repository)
}

/** A merge commit of HEAD and `theirs`, with what `theirs` brings in. */
export function mergeCommit(
  repository: MockGitRepository,
  theirs: string,
  subject: string,
  now: Date
): IntegrationOutcome {
  const head = requireHead(repository)
  return commitOnHead(
    repository,
    {
      otherParents: [theirs],
      message: { subject, body: "" },
      files: filesBroughtBy(repository.onlyIn(theirs, head)),
    },
    now
  )
}

/** HEAD moved forward to `theirs`, which holds it. */
export function fastForward(
  repository: MockGitRepository,
  theirs: string
): IntegrationOutcome {
  repository.advanceHead(theirs)
  return done(repository)
}

/**
 * HEAD's own commits replayed on top of `theirs`, oldest first, as new
 * commits; merges are dropped, as `git rebase` drops them.
 */
export function rebaseOnto(
  repository: MockGitRepository,
  theirs: string,
  now: Date
): IntegrationOutcome {
  const own = repository
    .onlyIn(requireHead(repository), theirs)
    .filter(({ parents }) => parents.length === 1)
    .reverse()
  repository.advanceHead(theirs)
  for (const commit of own) {
    commitOnHead(
      repository,
      {
        message: { subject: commit.subject, body: commit.body },
        files: commit.files,
        author: commit.author,
      },
      now
    )
  }
  return done(repository)
}

/** What a cherry-pick sequence needs to go on after a stop. */
interface PickSequence {
  /** Where an abort puts HEAD back. */
  readonly originalHead: string
  /** Oldest first. */
  readonly commits: readonly string[]
  readonly recordOrigin: boolean
}

/** The commit's message, `-x` adding where it was picked from. */
function pickedMessage(commit: MockCommit, recordOrigin: boolean): MockMessage {
  if (!recordOrigin) {
    return { subject: commit.subject, body: commit.body }
  }
  const origin = `(cherry picked from commit ${commit.sha})`
  return {
    subject: commit.subject,
    body: commit.body === "" ? origin : `${commit.body}\n\n${origin}`,
  }
}

/** `commit` copied onto HEAD, with `resolved` over its own files. */
export function copyOnHead(
  repository: MockGitRepository,
  commit: MockCommit,
  recordOrigin: boolean,
  resolved: readonly MockFile[],
  now: Date
): IntegrationOutcome {
  return commitOnHead(
    repository,
    {
      message: pickedMessage(commit, recordOrigin),
      files: withFiles(commit.files, resolved),
      author: commit.author,
    },
    now
  )
}

/** The commit `sha` of the world, or the GatewayError git answers. */
export function existingCommit(
  repository: MockGitRepository,
  sha: string
): MockCommit {
  const commit = repository.commit(sha)
  if (commit === undefined) {
    throw new GatewayError("not-found", {
      details: `fatal: bad revision '${sha}'`,
    })
  }
  return commit
}

/**
 * Copies the sequence's commits onto HEAD in turn; one that
 * `stopsWhenPicked` stops on `MOCK_CONFLICTING_FILE`, the rest pending.
 */
export function applyPicks(
  repository: MockGitRepository,
  { originalHead, commits, recordOrigin }: PickSequence,
  now: Date
): IntegrationOutcome {
  for (const [index, sha] of commits.entries()) {
    const commit = existingCommit(repository, sha)
    if (stopsWhenPicked(commit)) {
      return stop(
        repository,
        {
          kind: "cherry-pick",
          originalHead,
          current: sha,
          remaining: commits.slice(index + 1),
          recordOrigin,
        },
        [{ path: MOCK_CONFLICTING_FILE, kind: "both-modified" }]
      )
    }
    copyOnHead(repository, commit, recordOrigin, [], now)
  }
  return done(repository)
}

/**
 * The commits to pick, read from the world, in the order git applies
 * them; a merge commit or one that does not exist is a GatewayError.
 */
export function picksInOrder(
  repository: MockGitRepository,
  shas: readonly CommitSha[]
): readonly MockCommit[] {
  if (shas.length === 0) {
    throw new GatewayError("failed", {
      details: "there is no commit to cherry-pick",
    })
  }
  const commits = [...new Set(shas)].map((sha) =>
    existingCommit(repository, sha)
  )
  const merge = commits.find(({ parents }) => parents.length > 1)
  if (merge !== undefined) {
    throw new GatewayError("failed", {
      details: `error: commit ${merge.sha} is a merge but no -m option was given.\nfatal: cherry-pick failed`,
    })
  }
  const bySha = new Map(commits.map((commit) => [commit.sha, commit]))
  return chronologicalOrder(
    commits.map(({ sha, parents, committer }) => ({
      sha: mockSha(sha),
      parents: parents.map(mockSha),
      committedAt: committer.date,
    }))
  ).flatMap(({ sha }) => bySha.get(sha) ?? [])
}

/** Whether reverting `commit`, which HEAD holds, stops on a conflict. */
export function stopsWhenReverted({ files }: MockCommit): boolean {
  return files.some(({ path }) => path === MOCK_CONFLICTING_FILE)
}

/** `@@ -1,2 +3,4 @@ …` with its two ranges swapped. */
function reversedHunkHeader(header: string): string {
  return header.replace(/^@@ -(\S+) \+(\S+) @@/, "@@ -$2 +$1 @@")
}

/** What undoing `file`'s change records: the same change, backwards. */
function revertedFile(file: MockFile): MockFile {
  const status =
    file.status === "added"
      ? "deleted"
      : file.status === "deleted"
        ? "added"
        : file.status
  // A rename undone goes back from the new path to the old one.
  const renamedFrom = file.status === "renamed" ? file.oldPath : null
  return {
    status,
    path: renamedFrom ?? file.path,
    oldPath: renamedFrom === null ? file.oldPath : file.path,
    additions: file.deletions,
    deletions: file.additions,
    diff:
      file.diff.kind === "binary"
        ? file.diff
        : {
            ...file.diff,
            hunks: file.diff.hunks.map((hunk) => ({
              header: reversedHunkHeader(hunk.header),
              lines: hunk.lines.map((line) => ({
                ...line,
                kind:
                  line.kind === "addition"
                    ? "deletion"
                    : line.kind === "deletion"
                      ? "addition"
                      : "context",
                oldNumber: line.newNumber,
                newNumber: line.oldNumber,
              })),
            })),
          },
  }
}

/**
 * The message `git revert --no-edit` writes; a merge commit is reverted
 * against its first parent, which the message names.
 */
function revertMessage({ sha, subject, parents }: MockCommit): MockMessage {
  const [mainline] = parents
  return {
    subject: `Revert "${subject}"`,
    body:
      parents.length > 1 && mainline !== undefined
        ? `This reverts commit ${sha}, reversing\nchanges made to ${mainline}.`
        : `This reverts commit ${sha}.`,
  }
}

/** A commit on HEAD undoing `commit`, with `resolved` over its files. */
export function revertOnHead(
  repository: MockGitRepository,
  commit: MockCommit,
  resolved: readonly MockFile[],
  now: Date
): IntegrationOutcome {
  return commitOnHead(
    repository,
    {
      message: revertMessage(commit),
      files: withFiles(commit.files.map(revertedFile), resolved),
    },
    now
  )
}

/**
 * Reverts `commit`, which HEAD holds: one that `stopsWhenReverted` stops
 * on `MOCK_CONFLICTING_FILE`, the revert in progress.
 */
export function applyRevert(
  repository: MockGitRepository,
  commit: MockCommit,
  now: Date
): IntegrationOutcome {
  if (stopsWhenReverted(commit)) {
    return stop(
      repository,
      {
        kind: "revert",
        originalHead: requireHead(repository),
        current: commit.sha,
      },
      [{ path: MOCK_CONFLICTING_FILE, kind: "both-modified" }]
    )
  }
  return revertOnHead(repository, commit, [], now)
}
