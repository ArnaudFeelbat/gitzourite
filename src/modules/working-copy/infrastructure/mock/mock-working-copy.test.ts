import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"

import { describeWorkingCopyContract } from "../../application/ports/working-copy.contract"
import type { FileChange } from "../../domain/working-copy-status"
import { MockWorkingCopy } from "./mock-working-copy"

const LANTERNE = fictionalRepository("lanterne")
const CANOPEE = fictionalRepository("canopee")
const NO_LINES = { kind: "text", hunks: [], truncated: false } as const
const ONE_LINE = {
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
} as const

describeWorkingCopyContract(() => {
  const world = new MockGitWorld()
  // Lanterne has unmerged files; the other changes are made here.
  const { workTree } = world.repository(LANTERNE)
  const write = (change: FileChange) => {
    workTree.write({ ...change, diff: ONE_LINE })
  }
  const modified: FileChange = {
    status: "modified",
    path: "src/main.tsx",
    oldPath: null,
  }
  const untracked: FileChange = {
    status: "untracked",
    path: "notes/à faire.md",
    oldPath: null,
  }
  write(modified)
  write(untracked)
  write({ status: "untracked", path: "src/new.ts", oldPath: null })
  workTree.stage("src/new.ts")
  write({ status: "renamed", path: "src/b.ts", oldPath: "src/a.ts" })
  workTree.stage("src/b.ts")
  return {
    workingCopy: new MockWorkingCopy(world, instantClock),
    repository: LANTERNE,
    modified,
    untracked,
    added: { status: "added", path: "src/new.ts", oldPath: null },
    renamed: { status: "renamed", path: "src/b.ts", oldPath: "src/a.ts" },
    conflicted: "package.json",
    endConflicts: () => {
      world.repository(LANTERNE).setOperation(null)
      workTree.clearConflicts()
    },
  }
})

describe("MockWorkingCopy", () => {
  it("shows the nominal repository's work in progress of every kind", async () => {
    const status = await new MockWorkingCopy(
      new MockGitWorld(),
      instantClock
    ).status(CANOPEE)

    expect(new Set(status.unstaged.map(({ status }) => status))).toEqual(
      new Set(["modified", "deleted", "untracked"])
    )
    expect(status.staged.map(({ status }) => status)).toEqual(
      expect.arrayContaining(["added", "modified", "renamed"])
    )
    expect(status.staged.map(({ path }) => path)).toContain(
      "src/app/app-layout.tsx"
    )
    expect(status.unstaged.map(({ path }) => path)).toContain(
      "src/app/app-layout.tsx"
    )
  })

  it("diffs a binary change, and a path with no change as empty", async () => {
    const workingCopy = new MockWorkingCopy(new MockGitWorld(), instantClock)

    expect(
      await workingCopy.diff(CANOPEE, {
        path: "public/logo.png",
        oldPath: null,
        side: "unstaged",
      })
    ).toEqual({ kind: "binary" })
    expect(
      await workingCopy.diff(CANOPEE, {
        path: "README.md",
        oldPath: null,
        side: "staged",
      })
    ).toEqual(NO_LINES)
  })

  it("forgets a new file deleted before it was committed", async () => {
    const world = new MockGitWorld()
    const { workTree } = world.repository(CANOPEE)
    workTree.write({
      status: "deleted",
      path: "src/modules/onglets/tab-strip.tsx",
      oldPath: null,
      diff: NO_LINES,
    })
    const workingCopy = new MockWorkingCopy(world, instantClock)

    await workingCopy.stage(CANOPEE, {
      status: "deleted",
      path: "src/modules/onglets/tab-strip.tsx",
      oldPath: null,
    })

    const status = await workingCopy.status(CANOPEE)
    expect(status.staged.map(({ path }) => path)).not.toContain(
      "src/modules/onglets/tab-strip.tsx"
    )
  })
})
