import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"

import { GatewayError } from "@/shared/application"
import { tauriRejection } from "@/test/tauri-ipc"

import { gatewayErrorOf, invokeCommand } from "./tauri-invoke"

const greetingSchema = z.object({ greeting: z.string() })

afterEach(() => {
  clearMocks()
})

/** Fails every command the way Tauri does, with `payload`. */
function rejectEveryCommandWith(payload: unknown): void {
  mockIPC(() => tauriRejection(payload))
}

describe("invokeCommand", () => {
  it("passes the command and its arguments, and parses the answer", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { greeting: "bonjour" }
    })

    const outcome = await invokeCommand(
      "greet",
      { name: "Ada" },
      greetingSchema
    )

    expect(outcome).toEqual({ ok: true, value: { greeting: "bonjour" } })
    expect(calls).toEqual([{ command: "greet", args: { name: "Ada" } }])
  })

  it("returns a failure the command reported, as a value", async () => {
    rejectEveryCommandWith({
      kind: "auth-failed",
      message: "git clone failed",
      details: "fatal: Authentication failed",
    })

    expect(await invokeCommand("clone", {}, greetingSchema)).toEqual({
      ok: false,
      error: {
        kind: "auth-failed",
        message: "git clone failed",
        details: "fatal: Authentication failed",
      },
    })
  })

  it("keeps the operation an operation-in-progress failure names", async () => {
    rejectEveryCommandWith({
      kind: "operation-in-progress",
      message: "checkout refused",
      details: null,
      operation: "cherry-pick",
    })

    expect(await invokeCommand("checkout", {}, greetingSchema)).toEqual({
      ok: false,
      error: {
        kind: "operation-in-progress",
        message: "checkout refused",
        details: null,
        operation: "cherry-pick",
      },
    })
  })

  it("throws invalid-response for an answer that does not parse", async () => {
    mockIPC(() => ({ greeting: 42 }))

    await expect(
      invokeCommand("greet", {}, greetingSchema)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws invalid-response for a failure of an unknown kind", async () => {
    rejectEveryCommandWith({ kind: "exploded", message: "?", details: null })

    await expect(
      invokeCommand("greet", {}, greetingSchema)
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("throws unavailable when Tauri itself refuses the call", async () => {
    // How Tauri rejects an unknown command or a refused permission.
    rejectEveryCommandWith("command greet not found")

    await expect(
      invokeCommand("greet", {}, greetingSchema)
    ).rejects.toMatchObject({ kind: "unavailable" })
  })
})

describe("gatewayErrorOf", () => {
  it.each([
    ["not-a-repository", "not-found"],
    ["invalid-url", "not-found"],
    ["git-missing", "git-missing"],
    ["auth-failed", "unauthorized"],
    ["destination-exists", "conflict"],
    ["network", "unavailable"],
    ["not-found", "not-found"],
    ["rejected", "rejected"],
    ["protected-branch", "rejected"],
    ["would-overwrite", "conflict"],
    ["branch-exists", "conflict"],
    ["not-fully-merged", "conflict"],
    ["current-branch", "conflict"],
    ["no-remote", "not-found"],
    ["nothing-to-commit", "conflict"],
    ["nothing-to-amend", "conflict"],
    ["nothing-to-stash", "conflict"],
    ["unmerged-files", "conflict"],
    ["not-fast-forward", "conflict"],
    ["operation-in-progress", "conflict"],
    ["no-operation", "conflict"],
    ["head-moved", "conflict"],
    ["detached-head", "conflict"],
    ["not-on-branch", "conflict"],
    ["merge-in-range", "conflict"],
    ["dirty-working-tree", "conflict"],
    ["root-commit", "conflict"],
    ["worktree-dirty", "conflict"],
    ["no-upstream", "not-found"],
    ["not-on-remote", "not-found"],
    ["hook-failed", "rejected"],
    ["invalid-token", "rejected"],
    ["refused-url", "rejected"],
    ["keychain-failed", "failed"],
    ["identity-unknown", "failed"],
    ["invalid-branch-name", "failed"],
    ["invalid-tag-name", "failed"],
    ["failed", "failed"],
  ] as const)("turns %s into %s", (kind, expected) => {
    const error = gatewayErrorOf({ kind, message: "m", details: null })

    expect(error).toBeInstanceOf(GatewayError)
    expect(error.kind).toBe(expected)
  })

  it("keeps git's stderr as the details", () => {
    const error = gatewayErrorOf({
      kind: "failed",
      message: "git clone failed",
      details: "fatal: early EOF",
    })

    expect(error.details).toBe("fatal: early EOF")
  })
})
