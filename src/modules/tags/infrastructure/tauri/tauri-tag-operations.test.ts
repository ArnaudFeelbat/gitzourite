import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { tag } from "@/test/tags"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeTagOperationsContract } from "../../application/ports/tag-operations.contract"
import { TauriTagOperations } from "./tauri-tag-operations"

const CANOPEE = fictionalRepository("canopee")
const OFFLINE = fictionalRepository("lanterne")
const LOCAL_ONLY = fictionalRepository("atelier")

function refusal(kind: string, details: string | null = null) {
  return tauriRejection({ kind, message: "git failed", details })
}

/** Stands for src-tauri: answers by repository, tag name and place. */
function fakeRust(): void {
  mockIPC((command, args) => {
    if (command !== "delete_tag") {
      return tauriRejection(`unknown command ${command}`)
    }
    const path = commandArgument(args, "path")
    const name = commandArgument(args, "name")
    const toOrigin = commandArgument(args, "place") !== "local"
    if (name === "v9.9.9") return refusal("not-found")
    if (!toOrigin) return null
    if (path === LOCAL_ONLY) return refusal("no-remote")
    if (path === OFFLINE) {
      return refusal("network", "fatal: Could not resolve host: github.com")
    }
    if (name === "essai-local") return refusal("not-on-remote")
    return null
  })
}

afterEach(() => {
  clearMocks()
})

describeTagOperationsContract(() => {
  fakeRust()
  return {
    operations: new TauriTagOperations(),
    repository: CANOPEE,
    published: tag("v0.1.0"),
    localOnly: tag("essai-local"),
    missing: tag("v9.9.9"),
    offline: { repository: OFFLINE, tag: tag("v0.1.0") },
    local: { repository: LOCAL_ONLY, tag: tag("v0.1.0") },
  }
})

describe("TauriTagOperations", () => {
  it("sends a deletion as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriTagOperations().delete(CANOPEE, {
      name: tag("v1.0"),
      place: "everywhere",
    })

    expect(calls).toEqual([
      {
        command: "delete_tag",
        args: { path: CANOPEE, name: "v1.0", place: "everywhere" },
      },
    ])
  })

  it("reads a deletion origin refuses as rejected, with its words", async () => {
    mockIPC(() =>
      refusal("rejected", "! :refs/tags/v1.0 [remote rejected] (protected)")
    )

    expect(
      await new TauriTagOperations().delete(CANOPEE, {
        name: tag("v1.0"),
        place: "origin",
      })
    ).toEqual({
      ok: false,
      error: {
        kind: "rejected",
        details: "! :refs/tags/v1.0 [remote rejected] (protected)",
      },
    })
  })

  it("reads a refused login as auth-failed, with git's words", async () => {
    mockIPC(() => refusal("auth-failed", "fatal: Authentication failed"))

    expect(
      await new TauriTagOperations().delete(CANOPEE, {
        name: tag("v1.0"),
        place: "origin",
      })
    ).toEqual({
      ok: false,
      error: { kind: "auth-failed", details: "fatal: Authentication failed" },
    })
  })

  it("throws a GatewayError for a failure no deletion expects", async () => {
    mockIPC(() => refusal("invalid-tag-name", "fatal: bad name"))

    await expect(
      new TauriTagOperations().delete(CANOPEE, {
        name: tag("v1.0"),
        place: "local",
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "failed" })
  })

  it("throws invalid-response for a malformed answer", async () => {
    mockIPC(() => ({ deleted: true }))

    await expect(
      new TauriTagOperations().delete(CANOPEE, {
        name: tag("v1.0"),
        place: "local",
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
