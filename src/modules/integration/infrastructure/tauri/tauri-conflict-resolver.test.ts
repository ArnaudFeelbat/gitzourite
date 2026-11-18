import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeConflictResolverContract } from "../../application/ports/conflict-resolver.contract"
import { TauriConflictResolver } from "./tauri-conflict-resolver"

const BUSY = fictionalRepository("lanterne")
const IDLE = fictionalRepository("gitzourite")
const CONFLICTS = ["package.json", "src/app/app-toolbar.tsx"]
const HEAD = "c".repeat(40)

function refusal(kind: string, details: string | null = null) {
  return tauriRejection({ kind, message: `git ${kind}`, details })
}

/**
 * Stands for src-tauri over one cherry-pick stopped in `BUSY`: files are
 * marked resolved, then the operation continues or aborts.
 */
function fakeRust(): void {
  let inProgress = true
  const unmerged = new Set(CONFLICTS)
  const busy = (args: unknown) =>
    commandArgument(args, "path") === BUSY && inProgress
  mockIPC((command, args) => {
    switch (command) {
      case "operation_status":
        return busy(args)
          ? {
              operation: "cherry-pick",
              conflicts: [...unmerged].map((path) => ({
                path,
                kind: "both-modified",
              })),
            }
          : { operation: "none", conflicts: [] }
      case "mark_resolved": {
        if (!busy(args)) return refusal("no-operation")
        const file = commandArgument(args, "file")
        if (typeof file !== "string" || !unmerged.has(file)) {
          return refusal("not-found")
        }
        unmerged.delete(file)
        return null
      }
      case "continue_operation":
        if (!busy(args)) return refusal("no-operation")
        if (unmerged.size > 0) return refusal("unmerged-files")
        inProgress = false
        return { kind: "done", head: HEAD }
      case "abort_operation":
        if (!busy(args)) return refusal("no-operation")
        inProgress = false
        unmerged.clear()
        return null
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeConflictResolverContract(() => {
  fakeRust()
  return {
    resolver: new TauriConflictResolver(),
    busy: BUSY,
    operation: "cherry-pick",
    conflicts: CONFLICTS,
    idle: IDLE,
  }
})

describe("TauriConflictResolver", () => {
  it("sends the file to mark resolved as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriConflictResolver().markResolved(BUSY, "package.json")

    expect(calls).toEqual([
      { command: "mark_resolved", args: { path: BUSY, file: "package.json" } },
    ])
  })

  it("throws invalid-response for a malformed status", async () => {
    mockIPC(() => ({ operation: "bisect", conflicts: [] }))

    await expect(
      new TauriConflictResolver().status(BUSY)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws a GatewayError for a status Rust could not read", async () => {
    mockIPC(() => refusal("not-a-repository"))

    await expect(
      new TauriConflictResolver().status(BUSY)
    ).rejects.toMatchObject({ kind: "not-found" })
  })
})
