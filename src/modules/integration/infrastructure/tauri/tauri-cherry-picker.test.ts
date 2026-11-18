import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { commitSha } from "@/test/integration"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeCherryPickerContract } from "../../application/ports/cherry-picker.contract"
import { TauriCherryPicker } from "./tauri-cherry-picker"

const GITZOURITE = fictionalRepository("gitzourite")
const BUSY = fictionalRepository("lanterne")
const DIRTY = fictionalRepository("canopee")
const CLEAN = ["1".repeat(40), "2".repeat(40)]
const CONFLICTING = "3".repeat(40)
const APPLIED = "4".repeat(40)
const MERGE = "5".repeat(40)
const HEAD = "c".repeat(40)

function refusal(kind: string, details: string | null = `fatal: ${kind}`) {
  return tauriRejection({ kind, message: "git cherry-pick failed", details })
}

function cherryPick(args: unknown) {
  const path = commandArgument(args, "path")
  const commits: unknown = commandArgument(args, "commits")
  const first: unknown = Array.isArray(commits) ? commits.at(0) : undefined
  if (path === BUSY) return refusal("operation-in-progress", null)
  if (path === DIRTY) return refusal("would-overwrite")
  switch (first) {
    case CONFLICTING:
      return {
        kind: "conflicted",
        conflicts: [{ path: "package.json", kind: "both-modified" }],
      }
    case APPLIED:
      return refusal("nothing-to-commit")
    case MERGE:
      return refusal("failed", `error: commit ${MERGE} is a merge`)
    default:
      return { kind: "done", head: HEAD }
  }
}

afterEach(() => {
  clearMocks()
})

describeCherryPickerContract(() => {
  mockIPC((command, args) =>
    command === "cherry_pick"
      ? cherryPick(args)
      : tauriRejection(`unknown command ${command}`)
  )
  return {
    picker: new TauriCherryPicker(),
    repository: GITZOURITE,
    clean: CLEAN.map(commitSha),
    conflicting: commitSha(CONFLICTING),
    applied: commitSha(APPLIED),
    merge: commitSha(MERGE),
    busy: { repository: BUSY, commit: commitSha(CLEAN[0] ?? "") },
    dirty: { repository: DIRTY, commit: commitSha(CLEAN[0] ?? "") },
  }
})

describe("TauriCherryPicker", () => {
  it("sends the commits and -x as Rust reads them", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { kind: "done", head: HEAD }
    })

    await new TauriCherryPicker().cherryPick(GITZOURITE, {
      commits: CLEAN.map(commitSha),
      recordOrigin: true,
    })

    expect(calls).toEqual([
      {
        command: "cherry_pick",
        args: { path: GITZOURITE, commits: CLEAN, recordOrigin: true },
      },
    ])
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ kind: "conflicted", conflicts: [{ path: "a" }] }))

    await expect(
      new TauriCherryPicker().cherryPick(GITZOURITE, {
        commits: CLEAN.map(commitSha),
        recordOrigin: false,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
