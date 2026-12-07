import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { GONE_STASH, stashSha } from "@/test/stashes"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeStashOperationsContract } from "../../application/ports/stash-operations.contract"
import { TauriStashOperations } from "./tauri-stash-operations"

const DIRTY = fictionalRepository("canopee")
const CLEAN = fictionalRepository("gitzourite")
const STOPPED = fictionalRepository("lanterne")
const EMPTY = fictionalRepository("brouillon")

const APPLIES = "a".repeat(40)
const CONFLICTS = "b".repeat(40)
const OVERWRITES = "c".repeat(40)

function refusal(kind: string, details: string | null = null) {
  return tauriRejection({ kind, message: "git stash failed", details })
}

/**
 * Stands for src-tauri: each repository and stash answers as its name says,
 * and a stash dropped is gone.
 */
function fakeRust(): void {
  const stashes = new Set([APPLIES, CONFLICTS, OVERWRITES])
  mockIPC((command, args) => {
    const path = commandArgument(args, "path")
    const sha = commandArgument(args, "sha")
    switch (command) {
      case "stash_push":
        if (path === STOPPED) return refusal("operation-in-progress")
        return path === DIRTY ? null : refusal("nothing-to-stash")
      case "stash_apply":
      case "stash_pop": {
        if (sha === null && path === EMPTY) return refusal("not-found")
        if (sha === null) return { kind: "applied" }
        if (typeof sha !== "string" || !stashes.has(sha)) {
          return refusal("not-found")
        }
        if (sha === OVERWRITES) {
          return refusal(
            "would-overwrite",
            "error: Your local changes to the following files would be overwritten by merge:\n\tsrc/app.tsx"
          )
        }
        if (sha === CONFLICTS) {
          return {
            kind: "conflicted",
            conflicts: [{ path: "package.json", kind: "both-modified" }],
          }
        }
        return { kind: "applied" }
      }
      case "stash_drop":
        return typeof sha === "string" && stashes.delete(sha)
          ? null
          : refusal("not-found")
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeStashOperationsContract(() => {
  fakeRust()
  return {
    operations: new TauriStashOperations(),
    dirty: DIRTY,
    clean: CLEAN,
    stopped: STOPPED,
    empty: EMPTY,
    applies: { repository: CLEAN, stash: stashSha(APPLIES) },
    conflicts: {
      repository: CLEAN,
      stash: stashSha(CONFLICTS),
      file: "package.json",
    },
    overwrites: { repository: DIRTY, stash: stashSha(OVERWRITES) },
    gone: GONE_STASH,
  }
})

describe("TauriStashOperations", () => {
  it("sends each operation as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return command === "stash_apply" || command === "stash_pop"
        ? { kind: "applied" }
        : null
    })
    const operations = new TauriStashOperations()

    await operations.push(CLEAN)
    await operations.apply(CLEAN, stashSha(APPLIES))
    await operations.pop(CLEAN, null)
    await operations.drop(CLEAN, stashSha(APPLIES))

    expect(calls).toEqual([
      { command: "stash_push", args: { path: CLEAN } },
      { command: "stash_apply", args: { path: CLEAN, sha: APPLIES } },
      { command: "stash_pop", args: { path: CLEAN, sha: null } },
      { command: "stash_drop", args: { path: CLEAN, sha: APPLIES } },
    ])
  })

  it("reads unmerged files left by a stash as a refusal", async () => {
    mockIPC(() => refusal("unmerged-files"))

    expect(await new TauriStashOperations().pop(CLEAN, null)).toEqual({
      ok: false,
      error: { kind: "unmerged-files", details: null },
    })
  })

  it("throws a GatewayError for a failure no stash operation expects", async () => {
    mockIPC(() => refusal("failed", "fatal: bad object"))

    await expect(
      new TauriStashOperations().drop(CLEAN, stashSha(APPLIES))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "failed" })
  })

  it("throws invalid-response for a malformed answer", async () => {
    mockIPC(() => ({ kind: "stashed" }))

    await expect(
      new TauriStashOperations().apply(CLEAN, stashSha(APPLIES))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
