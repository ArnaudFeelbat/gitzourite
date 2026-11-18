import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { branch, fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeMergerContract } from "../../application/ports/merger.contract"
import { TauriMerger } from "./tauri-merger"

const GITZOURITE = fictionalRepository("gitzourite")
const BUSY = fictionalRepository("lanterne")
const DIRTY = fictionalRepository("canopee")
const HEAD = "c".repeat(40)

function refusal(kind: string, details: string | null = `fatal: ${kind}`) {
  return tauriRejection({ kind, message: "git merge failed", details })
}

/** The source's name, whichever kind it is. */
function sourceName(args: unknown): unknown {
  return commandArgument(commandArgument(args, "source"), "name")
}

function preview(args: unknown) {
  switch (sourceName(args)) {
    case "feat/x":
      return refusal("current-branch", null)
    case "feat/behind":
      return { commits: 2, fastForward: true }
    case "feat/merged":
      return { commits: 0, fastForward: false }
    default:
      return { commits: 3, fastForward: false }
  }
}

function merge(args: unknown) {
  const path = commandArgument(args, "path")
  const mode = commandArgument(commandArgument(args, "mode"), "kind")
  const name = sourceName(args)
  if (path === BUSY) return refusal("operation-in-progress", null)
  if (path === DIRTY) {
    return refusal(
      "would-overwrite",
      "error: Your local changes to the following files would be overwritten by merge:"
    )
  }
  if (name === "feat/merged") return { kind: "up-to-date" }
  if (name === "feat/conflit") {
    return {
      kind: "conflicted",
      conflicts: [{ path: "package.json", kind: "both-modified" }],
    }
  }
  if (mode === "fast-forward" && name !== "feat/behind") {
    return refusal("not-fast-forward")
  }
  const message = commandArgument(commandArgument(args, "mode"), "message")
  if (commandArgument(message, "summary") === "WIP") {
    return refusal("hook-failed")
  }
  return { kind: "done", head: HEAD }
}

/** Stands for src-tauri: answers by repository and source name. */
function fakeRust(): void {
  mockIPC((command, args) => {
    switch (command) {
      case "merge_preview":
        return preview(args)
      case "merge_branch":
        return merge(args)
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeMergerContract(() => {
  fakeRust()
  return {
    merger: new TauriMerger(),
    repository: GITZOURITE,
    fastForward: {
      kind: "remote",
      remote: "origin",
      name: branch("feat/behind"),
    },
    diverged: { kind: "local", name: branch("develop") },
    merged: { kind: "local", name: branch("feat/merged") },
    conflicting: { kind: "local", name: branch("feat/conflit") },
    current: { kind: "local", name: branch("feat/x") },
    refusedMessage: { summary: "WIP", description: null },
    busy: {
      repository: BUSY,
      source: { kind: "local", name: branch("develop") },
    },
    dirty: {
      repository: DIRTY,
      source: { kind: "local", name: branch("develop") },
    },
  }
})

describe("TauriMerger", () => {
  it("sends the source and the mode as Rust reads them", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { kind: "done", head: HEAD }
    })

    await new TauriMerger().merge(
      GITZOURITE,
      { kind: "remote", remote: "origin", name: branch("feat/x") },
      { kind: "squash", message: { summary: "Squash x", description: null } }
    )

    expect(calls).toEqual([
      {
        command: "merge_branch",
        args: {
          path: GITZOURITE,
          source: { kind: "remote", remote: "origin", name: "feat/x" },
          mode: {
            kind: "squash",
            message: { summary: "Squash x", description: null },
          },
        },
      },
    ])
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ kind: "done", head: "abc" }))

    await expect(
      new TauriMerger().merge(
        GITZOURITE,
        { kind: "local", name: branch("develop") },
        { kind: "merge-commit" }
      )
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws a GatewayError for a failure no merge expects", async () => {
    mockIPC(() => refusal("identity-unknown"))

    await expect(
      new TauriMerger().merge(
        GITZOURITE,
        { kind: "local", name: branch("develop") },
        { kind: "merge-commit" }
      )
    ).rejects.toMatchObject({
      kind: "failed",
      details: "fatal: identity-unknown",
    })
  })
})
