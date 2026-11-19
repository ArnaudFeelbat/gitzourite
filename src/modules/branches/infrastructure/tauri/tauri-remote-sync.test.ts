import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch, fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeRemoteSyncContract } from "../../application/ports/remote-sync.contract"
import { TauriRemoteSync } from "./tauri-remote-sync"

const CANOPEE = fictionalRepository("canopee")
const OFFLINE = fictionalRepository("lanterne")
const LOCAL_ONLY = fictionalRepository("atelier")
const CURRENT = "d".repeat(40)
const STALE = "e".repeat(40)

function refusal(kind: string, details: string | null = `fatal: ${kind}`) {
  return tauriRejection({ kind, message: "git push failed", details })
}

function push(args: unknown, force: boolean) {
  const path = commandArgument(args, "path")
  const name = commandArgument(args, "name")
  if (path === LOCAL_ONLY) return refusal("no-remote", null)
  if (force && name === "main") return refusal("protected-branch", null)
  if (name === "feat/behind") {
    const leased = force && commandArgument(args, "expected") === CURRENT
    if (!leased) return refusal("rejected", " ! [rejected] feat/behind")
  }
  return {
    remote: "origin",
    branch: name,
    upstreamSet: name === "feat/new",
  }
}

function deleteRemote(args: unknown) {
  const path = commandArgument(args, "path")
  const name = commandArgument(args, "name")
  if (path === LOCAL_ONLY) return refusal("no-remote", null)
  if (name === "main") return refusal("protected-branch", null)
  if (path === OFFLINE) {
    return refusal("network", "fatal: Could not resolve host: github.com")
  }
  return null
}

/** Stands for src-tauri: answers by repository and branch name. */
function fakeRust(): void {
  mockIPC((command, args) => {
    switch (command) {
      case "fetch_all":
        return commandArgument(args, "path") === OFFLINE
          ? refusal("network", "fatal: Could not resolve host: github.com")
          : null
      case "push_branch":
        return push(args, false)
      case "force_push_branch":
        return push(args, true)
      case "delete_remote_branch":
        return deleteRemote(args)
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeRemoteSyncContract(() => {
  fakeRust()
  const current = parseCommitSha(CURRENT)
  const stale = parseCommitSha(STALE)
  if (current === null || stale === null) throw new Error("fixture")
  return {
    remotes: new TauriRemoteSync(),
    repository: CANOPEE,
    offline: OFFLINE,
    fastForward: branch("develop"),
    unpublished: branch("feat/new"),
    behindRemote: branch("feat/behind"),
    leases: { current, stale },
    local: { repository: LOCAL_ONLY, branch: branch("develop") },
    protectedBranch: branch("main"),
  }
})

describe("TauriRemoteSync", () => {
  it("sends the lease as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { remote: "origin", branch: "feat/x", upstreamSet: false }
    })
    const expected = parseCommitSha(CURRENT)
    if (expected === null) throw new Error("fixture")

    await new TauriRemoteSync().forcePush(CANOPEE, {
      name: branch("feat/x"),
      expected,
    })

    expect(calls).toEqual([
      {
        command: "force_push_branch",
        args: { path: CANOPEE, name: "feat/x", expected: CURRENT },
      },
    ])
  })

  it("sends a remote deletion as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriRemoteSync().deleteRemote(CANOPEE, {
      remote: "upstream",
      name: branch("feat/x"),
    })

    expect(calls).toEqual([
      {
        command: "delete_remote_branch",
        args: { path: CANOPEE, remote: "upstream", name: "feat/x" },
      },
    ])
  })

  it("reads a deletion the remote refuses as rejected, with its words", async () => {
    mockIPC(() =>
      refusal("rejected", "! :refs/heads/feat/x [remote rejected] (protected)")
    )

    expect(
      await new TauriRemoteSync().deleteRemote(CANOPEE, {
        remote: "origin",
        name: branch("feat/x"),
      })
    ).toEqual({
      ok: false,
      error: {
        kind: "rejected",
        details: "! :refs/heads/feat/x [remote rejected] (protected)",
      },
    })
  })

  it("throws a GatewayError for a deletion failure no one expects", async () => {
    mockIPC(() => refusal("invalid-branch-name"))

    await expect(
      new TauriRemoteSync().deleteRemote(CANOPEE, {
        remote: "origin",
        name: branch("feat/x"),
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "failed" })
  })

  it("reads a refused login as auth-failed", async () => {
    mockIPC(() => refusal("auth-failed"))

    expect(await new TauriRemoteSync().fetch(CANOPEE)).toMatchObject({
      ok: false,
      error: { kind: "auth-failed" },
    })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ remote: "origin" }))

    await expect(
      new TauriRemoteSync().push(CANOPEE, branch("develop"))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
    await expect(
      new TauriRemoteSync().deleteRemote(CANOPEE, {
        remote: "origin",
        name: branch("develop"),
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws a GatewayError for a failure no push expects", async () => {
    mockIPC(() => refusal("failed", "remote: [remote rejected] hook declined"))

    await expect(
      new TauriRemoteSync().push(CANOPEE, branch("develop"))
    ).rejects.toMatchObject({ kind: "failed" })
  })
})
