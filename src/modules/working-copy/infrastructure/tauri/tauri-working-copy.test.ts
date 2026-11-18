import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import type {
  MockChange,
  MockFileDiff,
} from "@/shared/infrastructure/mock/mock-git-types"
import { MockWorkTree } from "@/shared/infrastructure/mock/mock-work-tree"
import { fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeWorkingCopyContract } from "../../application/ports/working-copy.contract"
import type { FileChange } from "../../domain/working-copy-status"
import { TauriWorkingCopy } from "./tauri-working-copy"

const CANOPEE = fictionalRepository("canopee")

const ADDITION: MockFileDiff = {
  kind: "text",
  hunks: [
    {
      header: "@@ -0,0 +1 @@",
      lines: [
        {
          kind: "addition",
          content: "x",
          oldNumber: null,
          newNumber: 1,
          noNewline: false,
        },
      ],
    },
  ],
  truncated: false,
}

function pending(change: FileChange): MockChange {
  return { ...change, diff: ADDITION }
}

const MODIFIED: FileChange = {
  status: "modified",
  path: "a b.ts",
  oldPath: null,
}
const UNTRACKED: FileChange = {
  status: "untracked",
  path: "notes/été.md",
  oldPath: null,
}
const ADDED: FileChange = { status: "added", path: "new.ts", oldPath: null }
const RENAMED: FileChange = {
  status: "renamed",
  path: "after.ts",
  oldPath: "before.ts",
}
const CONFLICTED = "package.json"

/** Rust's view of a change: no diff with it. */
function changeDto({ status, path, oldPath }: MockChange) {
  return { status, path, oldPath }
}

/** Rust's diff, hunks with their counts. */
function diffDto(diff: MockFileDiff) {
  return diff.kind === "binary"
    ? diff
    : {
        ...diff,
        hunks: diff.hunks.map((hunk) => ({
          ...hunk,
          oldStart: 0,
          oldLines: 0,
          newStart: 1,
          newLines: hunk.lines.length,
        })),
      }
}

/** Stands for src-tauri: an index in memory, as git would keep it. */
function fakeRust(): void {
  const tree = new MockWorkTree({
    staged: [pending(ADDED), pending(RENAMED)],
    unstaged: [pending(MODIFIED), pending(UNTRACKED)],
    conflicted: [{ path: CONFLICTED, kind: "both-modified" }],
  })
  const fileOf = (args: unknown) =>
    String(commandArgument(commandArgument(args, "file"), "path"))
  mockIPC((command, args) => {
    switch (command) {
      case "working_copy_status":
        return {
          staged: tree.staged.map(changeDto),
          unstaged: tree.unstaged.map(changeDto),
          conflicted: tree.conflicted,
        }
      case "stage_file": {
        const path = fileOf(args)
        if (tree.isConflicted(path)) {
          return tauriRejection({
            kind: "unmerged-files",
            message: `${path} is unmerged`,
            details: null,
          })
        }
        tree.stage(path)
        return null
      }
      case "unstage_file":
        tree.unstage(fileOf(args))
        return null
      case "stage_all":
        tree.stageAll()
        return null
      case "unstage_all":
        tree.unstageAll()
        return null
      case "working_file_diff": {
        const side = commandArgument(commandArgument(args, "file"), "side")
        const change = tree.change(
          side === "staged" ? "staged" : "unstaged",
          fileOf(args)
        )
        return diffDto(
          change?.diff ?? { kind: "text", hunks: [], truncated: false }
        )
      }
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeWorkingCopyContract(() => {
  fakeRust()
  return {
    workingCopy: new TauriWorkingCopy(),
    repository: CANOPEE,
    modified: MODIFIED,
    untracked: UNTRACKED,
    added: ADDED,
    renamed: RENAMED,
    conflicted: CONFLICTED,
  }
})

describe("TauriWorkingCopy", () => {
  it("sends each file and side as Rust reads them", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return command === "working_file_diff" ? { kind: "binary" } : null
    })
    const workingCopy = new TauriWorkingCopy()

    await workingCopy.unstage(CANOPEE, RENAMED)
    await workingCopy.stage(CANOPEE, MODIFIED)
    await workingCopy.diff(CANOPEE, {
      path: "notes/été.md",
      oldPath: null,
      side: "untracked",
    })

    expect(calls).toEqual([
      {
        command: "unstage_file",
        args: {
          path: CANOPEE,
          file: { path: "after.ts", oldPath: "before.ts" },
        },
      },
      {
        command: "stage_file",
        args: { path: CANOPEE, file: { path: "a b.ts", oldPath: null } },
      },
      {
        command: "working_file_diff",
        args: {
          path: CANOPEE,
          file: { path: "notes/été.md", oldPath: null, side: "untracked" },
        },
      },
    ])
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ staged: [{ status: "exploded", path: 1 }] }))

    await expect(new TauriWorkingCopy().status(CANOPEE)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })

  it("throws the GatewayError of a failure git reported", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "not-a-repository",
        message: "git status failed",
        details: "fatal: not a git repository",
      })
    )

    await expect(new TauriWorkingCopy().status(CANOPEE)).rejects.toMatchObject({
      kind: "not-found",
      details: "fatal: not a git repository",
    })
  })
})
