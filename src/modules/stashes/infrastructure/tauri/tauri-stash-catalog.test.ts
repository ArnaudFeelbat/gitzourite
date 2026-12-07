import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { GONE_STASH, stashSha } from "@/test/stashes"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeStashCatalogContract } from "../../application/ports/stash-catalog.contract"
import type { StashListDto } from "./dto"
import { TauriStashCatalog } from "./tauri-stash-catalog"

const CANOPEE = fictionalRepository("canopee")
const EMPTY = fictionalRepository("brouillon")
const NEWER = "a".repeat(40)
const OLDER = "c".repeat(40)
const BASE = "b".repeat(40)

const LIST: StashListDto = [
  { index: 0, sha: NEWER, base: BASE, message: "On main: idée", date: 2000 },
  {
    index: 1,
    sha: OLDER,
    base: BASE,
    message: "WIP on feat/x: bbbbbbb base",
    date: 1000,
  },
]

const FILES = [
  {
    status: "added",
    path: "notes/à reprendre.md",
    oldPath: null,
    additions: 2,
    deletions: 0,
  },
  {
    status: "modified",
    path: "src/app.tsx",
    oldPath: null,
    additions: 1,
    deletions: 1,
  },
]

const ADDED = {
  kind: "text",
  truncated: false,
  hunks: [
    {
      header: "@@ -0,0 +1,1 @@",
      oldStart: 0,
      oldLines: 0,
      newStart: 1,
      newLines: 1,
      lines: [
        {
          kind: "addition",
          content: "à reprendre",
          oldNumber: null,
          newNumber: 1,
          noNewline: false,
        },
      ],
    },
  ],
}

function notFound() {
  return tauriRejection({
    kind: "not-found",
    message: "no stash",
    details: null,
  })
}

/** Stands for src-tauri: canopee has two stashes, brouillon none. */
function fakeRust(list: unknown = LIST): void {
  mockIPC((command, args) => {
    const path = commandArgument(args, "path")
    const sha = commandArgument(args, "sha")
    switch (command) {
      case "list_stashes":
        return path === CANOPEE ? list : []
      case "stash_files":
        return sha === OLDER ? FILES : notFound()
      case "stash_file_diff":
        return sha === OLDER ? ADDED : notFound()
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeStashCatalogContract(() => {
  fakeRust()
  return {
    catalog: new TauriStashCatalog(),
    repository: CANOPEE,
    stash: {
      sha: stashSha(OLDER),
      base: stashSha(BASE),
      message: "WIP on feat/x: bbbbbbb base",
      modified: "src/app.tsx",
      untracked: "notes/à reprendre.md",
    },
    empty: EMPTY,
    gone: GONE_STASH,
  }
})

describe("TauriStashCatalog", () => {
  it("asks for a file's diff as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { kind: "binary" }
    })

    await new TauriStashCatalog().fileDiff(CANOPEE, {
      sha: stashSha(OLDER),
      path: "src/new.ts",
      oldPath: "src/old.ts",
    })

    expect(calls).toEqual([
      {
        command: "stash_file_diff",
        args: {
          path: CANOPEE,
          sha: OLDER,
          file: { path: "src/new.ts", oldPath: "src/old.ts" },
        },
      },
    ])
  })

  it("throws invalid-response for a malformed payload", async () => {
    fakeRust({ stashes: "nope" })

    await expect(new TauriStashCatalog().list(CANOPEE)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })

  it("throws invalid-response for a commit id git would never give", async () => {
    fakeRust([{ ...LIST[0], sha: "abc" }])

    await expect(new TauriStashCatalog().list(CANOPEE)).rejects.toMatchObject({
      kind: "invalid-response",
    })
  })
})
