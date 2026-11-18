import { parseCommitSha, type CommitSha } from "@/modules/history"
import type {
  MockChange,
  MockFile,
} from "@/shared/infrastructure/mock/mock-git-types"
import type { MockWorkTree } from "@/shared/infrastructure/mock/mock-work-tree"

import type {
  FileChange,
  WorkingCopyStatus,
} from "../../domain/working-copy-status"

/** A world's sha, which the world makes well-formed. */
export function mockSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) {
    throw new Error(`The mock world made a malformed sha: ${text}`)
  }
  return sha
}

function changeOf({ status, path, oldPath }: MockChange): FileChange {
  return { status, path, oldPath }
}

/** A world's working copy, as `git status` would describe it. */
export function statusOf(workTree: MockWorkTree): WorkingCopyStatus {
  return {
    staged: workTree.staged.map(changeOf),
    unstaged: workTree.unstaged.map(changeOf),
    conflicted: workTree.conflicted.map(({ path, kind }) => ({ path, kind })),
  }
}

/** A staged change as the commit that takes it records it. */
export function committedFileOf(change: MockChange): MockFile {
  const lines =
    change.diff.kind === "text"
      ? change.diff.hunks.flatMap((hunk) => hunk.lines)
      : null
  return {
    status: change.status === "untracked" ? "added" : change.status,
    path: change.path,
    oldPath: change.oldPath,
    additions:
      lines === null
        ? null
        : lines.filter(({ kind }) => kind === "addition").length,
    deletions:
      lines === null
        ? null
        : lines.filter(({ kind }) => kind === "deletion").length,
    diff: change.diff,
  }
}
