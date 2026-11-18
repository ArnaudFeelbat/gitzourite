import { parseCommitSha, type CommitSha } from "@/modules/history"
import type { MockChange } from "@/shared/infrastructure/mock/mock-git-types"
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
