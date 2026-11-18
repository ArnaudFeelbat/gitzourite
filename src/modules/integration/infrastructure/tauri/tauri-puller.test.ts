import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { branch, fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describePullerContract } from "../../application/ports/puller.contract"
import { TauriPuller } from "./tauri-puller"

const BEHIND = fictionalRepository("behind")
const DIVERGED = fictionalRepository("diverged")
const UP_TO_DATE = fictionalRepository("up-to-date")
const NO_UPSTREAM = fictionalRepository("atelier")
const BUSY = fictionalRepository("chantier")
const DIRTY = fictionalRepository("canopee")
const OFFLINE = fictionalRepository("lanterne")
const HEAD = "c".repeat(40)

function refusal(kind: string, details: string | null = `fatal: ${kind}`) {
  return tauriRejection({ kind, message: "git pull failed", details })
}

function pull(args: unknown) {
  const path = commandArgument(args, "path")
  const mode = commandArgument(args, "mode")
  switch (path) {
    case NO_UPSTREAM:
      return refusal("no-upstream", null)
    case BUSY:
      return refusal("operation-in-progress", null)
    case DIRTY:
      return refusal(
        "would-overwrite",
        "error: Your local changes to the following files would be overwritten by merge:"
      )
    case OFFLINE:
      return refusal("network", "fatal: Could not resolve host: github.com")
    case UP_TO_DATE:
      return { kind: "up-to-date" }
    case DIVERGED:
      return mode === "fast-forward"
        ? refusal("not-fast-forward")
        : { kind: "done", head: HEAD }
    default:
      return { kind: "done", head: HEAD }
  }
}

/** Stands for src-tauri: answers by repository. */
function fakeRust(): void {
  mockIPC((command, args) => {
    switch (command) {
      case "pull_current":
      case "pull_branch":
        return pull(args)
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

function request(into: string) {
  return {
    remote: "origin",
    name: branch(into),
    into: branch(into),
    intoCheckedOut: false,
    mode: "fast-forward",
  } as const
}

afterEach(() => {
  clearMocks()
})

describePullerContract(() => {
  fakeRust()
  return {
    puller: new TauriPuller(),
    behind: BEHIND,
    diverged: DIVERGED,
    upToDate: UP_TO_DATE,
    noUpstream: NO_UPSTREAM,
    busy: BUSY,
    dirty: DIRTY,
    elsewhere: { repository: BEHIND, request: request("feat/x") },
    offline: { repository: OFFLINE, request: request("feat/x") },
  }
})

describe("TauriPuller", () => {
  it("sends a pull into a branch as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { kind: "done", head: HEAD }
    })

    await new TauriPuller().pullInto(BEHIND, {
      remote: "origin",
      name: branch("feat/x"),
      into: branch("feat/y"),
      intoCheckedOut: true,
      mode: "rebase",
    })

    expect(calls).toEqual([
      {
        command: "pull_branch",
        args: {
          path: BEHIND,
          remote: "origin",
          name: "feat/x",
          into: "feat/y",
          mode: "rebase",
        },
      },
    ])
  })

  it("reads a refused login as auth-failed", async () => {
    mockIPC(() => refusal("auth-failed"))

    expect(await new TauriPuller().pullCurrent(BEHIND, "merge")).toMatchObject({
      ok: false,
      error: { kind: "auth-failed" },
    })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ kind: "fast-forwarded" }))

    await expect(
      new TauriPuller().pullCurrent(BEHIND, "merge")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws a GatewayError for a failure no pull expects", async () => {
    mockIPC(() => refusal("current-branch"))

    await expect(
      new TauriPuller().pullInto(BEHIND, request("feat/x"))
    ).rejects.toMatchObject({ kind: "conflict" })
  })
})
