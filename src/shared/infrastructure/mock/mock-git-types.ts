// The fictional git world's vocabulary. Plain strings and structures, not
// a module's domain types: shared/ never imports a module, so each module's
// mock adapter maps these to its own domain (branding a sha with its parser).

export interface MockSignature {
  readonly name: string
  readonly email: string
  readonly date: Date
}

export type MockFileStatus =
  "added" | "modified" | "deleted" | "renamed" | "copied" | "type-changed"

export interface MockDiffLine {
  readonly kind: "context" | "addition" | "deletion"
  readonly content: string
  readonly oldNumber: number | null
  readonly newNumber: number | null
  readonly noNewline: boolean
}

export interface MockDiffHunk {
  readonly header: string
  readonly lines: readonly MockDiffLine[]
}

export type MockFileDiff =
  | { readonly kind: "binary" }
  | {
      readonly kind: "text"
      readonly hunks: readonly MockDiffHunk[]
      readonly truncated: boolean
    }

/** A file a commit changed against its first parent, with its diff. */
export interface MockFile {
  readonly status: MockFileStatus
  readonly path: string
  readonly oldPath: string | null
  /** Null for a binary file. */
  readonly additions: number | null
  readonly deletions: number | null
  readonly diff: MockFileDiff
}

export interface MockCommit {
  /** 40 lowercase hex digits. */
  readonly sha: string
  /** The first parent first; none for a root commit. */
  readonly parents: readonly string[]
  readonly author: MockSignature
  readonly committer: MockSignature
  readonly subject: string
  /** The message after the summary; empty for a one-line message. */
  readonly body: string
  readonly files: readonly MockFile[]
}

export type MockHead =
  | { readonly kind: "branch"; readonly name: string }
  | { readonly kind: "detached"; readonly sha: string }
  | { readonly kind: "unborn"; readonly branch: string }

/** The remote branch a local branch tracks: `origin` and `feat/x`. */
export interface MockUpstream {
  readonly remote: string
  readonly name: string
}

export interface MockLocalBranch {
  readonly name: string
  readonly tip: string
  readonly upstream: MockUpstream | null
}

/**
 * A remote branch: as a remote-tracking ref of the repository (what the
 * last fetch saw), or as the remote's own branch (what a fetch would see).
 */
export interface MockRemoteBranch {
  readonly remote: string
  readonly name: string
  readonly tip: string
}

export interface MockTag {
  readonly name: string
  readonly target: string
}

/** A tag as a remote holds it: what a push sent there, or others did. */
export interface MockRemoteTag extends MockTag {
  readonly remote: string
}

/** What a working-copy change is: a commit's kinds, or a file git does not track. */
export type MockChangeStatus = MockFileStatus | "untracked"

/** A file's change on one side of the index, with its diff. */
export interface MockChange {
  readonly status: MockChangeStatus
  readonly path: string
  /** The path before a rename or a copy, only for one. */
  readonly oldPath: string | null
  readonly diff: MockFileDiff
}

export type MockConflictKind =
  | "both-deleted"
  | "added-by-us"
  | "deleted-by-them"
  | "added-by-them"
  | "deleted-by-us"
  | "both-added"
  | "both-modified"

/** A file a merge, a cherry-pick or a rebase left unmerged. */
export interface MockConflict {
  readonly path: string
  readonly kind: MockConflictKind
}

/**
 * Work put aside with `git stash`: its own commit stands on `base`, and it
 * holds the working copy's changes as they were, untracked files included.
 */
export interface MockStash {
  /** 40 lowercase hex digits: the stash commit's id. */
  readonly sha: string
  /** The commit it was stashed on. */
  readonly base: string
  /** As git writes it: `WIP on main: 1a2b3c4 subject`, `On main: text`. */
  readonly message: string
  readonly date: Date
  /** What it holds, by path: tracked changes and untracked files. */
  readonly changes: readonly MockChange[]
}

/** A working copy as it starts. */
export interface MockWorkingCopySeed {
  readonly staged: readonly MockChange[]
  readonly unstaged: readonly MockChange[]
  readonly conflicted: readonly MockConflict[]
}

/** A commit's message as git keeps it: its first line, and what follows. */
export interface MockMessage {
  readonly subject: string
  /** Empty for a one-line message. */
  readonly body: string
}

/**
 * A merge, a squash merge, a cherry-pick, a revert or a rebase stopped on
 * conflicts,
 * with what continuing or aborting it needs: it stays in progress until
 * then.
 */
export type MockOperation =
  /** Continuing commits HEAD and `theirs`, with `files`, as `message`. */
  | {
      readonly kind: "merge"
      readonly theirs: string
      readonly message: MockMessage
      readonly files: readonly MockFile[]
    }
  /** Continuing commits `files` on HEAD alone, as `message`. */
  | {
      readonly kind: "squash-merge"
      readonly message: MockMessage
      readonly files: readonly MockFile[]
    }
  /**
   * Stopped on `current`, with `remaining` to apply after it, oldest
   * first; aborting puts HEAD back on `originalHead`.
   */
  | {
      readonly kind: "cherry-pick"
      readonly originalHead: string
      readonly current: string
      readonly remaining: readonly string[]
      readonly recordOrigin: boolean
    }
  /**
   * Stopped reverting `current`; continuing commits its revert, aborting
   * puts HEAD back on `originalHead`.
   */
  | {
      readonly kind: "revert"
      readonly originalHead: string
      readonly current: string
    }
  /**
   * A drop or a move of a commit of `branch`, stopped replaying `current`
   * with `remaining` to replay after it, oldest first; aborting puts
   * `branch` back on `originalTip`. Unlike git, the mock keeps HEAD on the
   * branch while the rebase is stopped.
   */
  | {
      readonly kind: "rebase"
      readonly branch: string
      readonly originalTip: string
      readonly current: string
      readonly remaining: readonly string[]
    }
