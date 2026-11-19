import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { commitSha } from "@/test/integration"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeReverterContract } from "../../application/ports/reverter.contract"
import { TauriReverter } from "./tauri-reverter"

const GITZOURITE = fictionalRepository("gitzourite")
const BUSY = fictionalRepository("lanterne")
const DIRTY = fictionalRepository("canopee")
const CLEAN = "1".repeat(40)
const CONFLICTING = "2".repeat(40)
const EMPTY = "3".repeat(40)
const MERGE = "4".repeat(40)
const HOOKED = "5".repeat(40)
const HEAD = "c".repeat(40)

function refusal(kind: string, details: string | null = `fatal: ${kind}`) {
  return tauriRejection({ kind, message: "git revert failed", details })
}

function revert(args: unknown) {
  const path = commandArgument(args, "path")
  if (path === BUSY) return refusal("operation-in-progress", null)
  if (path === DIRTY) return refusal("would-overwrite")
  switch (commandArgument(args, "commit")) {
    case CONFLICTING:
      return {
        kind: "conflicted",
        conflicts: [{ path: "package.json", kind: "both-modified" }],
      }
    case EMPTY:
      return refusal("nothing-to-commit")
    case HOOKED:
      return refusal("hook-failed")
    default:
      return { kind: "done", head: HEAD }
  }
}

afterEach(() => {
  clearMocks()
})

describeReverterContract(() => {
  mockIPC((command, args) =>
    command === "revert_commit"
      ? revert(args)
      : tauriRejection(`unknown command ${command}`)
  )
  return {
    reverter: new TauriReverter(),
    repository: GITZOURITE,
    clean: commitSha(CLEAN),
    conflicting: commitSha(CONFLICTING),
    empty: commitSha(EMPTY),
    merge: commitSha(MERGE),
    busy: { repository: BUSY, commit: commitSha(CLEAN) },
    dirty: { repository: DIRTY, commit: commitSha(CLEAN) },
  }
})

describe("TauriReverter", () => {
  it("sends the commit as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { kind: "done", head: HEAD }
    })

    await new TauriReverter().revert(GITZOURITE, commitSha(CLEAN))

    expect(calls).toEqual([
      { command: "revert_commit", args: { path: GITZOURITE, commit: CLEAN } },
    ])
  })

  it("answers a hook's refusal as an outcome", async () => {
    mockIPC((_command, args) => revert(args))

    expect(
      await new TauriReverter().revert(GITZOURITE, commitSha(HOOKED))
    ).toEqual({
      ok: false,
      error: { kind: "hook-failed", details: "fatal: hook-failed" },
    })
  })

  it("throws a GatewayError for a failure no revert expects", async () => {
    mockIPC(() => refusal("not-found"))

    await expect(
      new TauriReverter().revert(GITZOURITE, commitSha(CLEAN))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ kind: "done", head: "not a sha" }))

    await expect(
      new TauriReverter().revert(GITZOURITE, commitSha(CLEAN))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
