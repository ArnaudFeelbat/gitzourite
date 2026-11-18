import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeCommitterContract } from "../../application/ports/committer.contract"
import { TauriCommitter } from "./tauri-committer"

const STAGED = fictionalRepository("canopee")
const CLEAN = fictionalRepository("gitzourite")
const UNBORN = fictionalRepository("brouillon")
const CONFLICTED = fictionalRepository("lanterne")

function refusal(kind: string, details: string | null = null) {
  return tauriRejection({ kind, message: "git commit failed", details })
}

interface FakeRepository {
  staged: boolean
  head: { sha: string; message: string } | null
  readonly conflicted: boolean
}

/** Stands for src-tauri: each repository's HEAD and index, in memory. */
function fakeRust(): void {
  let commits = 0
  const repositories = new Map<unknown, FakeRepository>([
    [
      STAGED,
      {
        staged: true,
        head: { sha: "a".repeat(40), message: "x" },
        conflicted: false,
      },
    ],
    [
      CLEAN,
      {
        staged: false,
        head: { sha: "b".repeat(40), message: "y" },
        conflicted: false,
      },
    ],
    [UNBORN, { staged: false, head: null, conflicted: false }],
    [
      CONFLICTED,
      {
        staged: true,
        head: { sha: "c".repeat(40), message: "z" },
        conflicted: true,
      },
    ],
  ])
  mockIPC((command, args) => {
    const repository = repositories.get(commandArgument(args, "path"))
    if (repository === undefined) {
      return refusal("not-a-repository")
    }
    switch (command) {
      case "commit_changes": {
        const amend = commandArgument(args, "amend") === true
        const message = commandArgument(args, "message")
        const summary = String(commandArgument(message, "summary"))
        const description = commandArgument(message, "description")
        if (repository.conflicted) return refusal("unmerged-files")
        if (amend && repository.head === null)
          return refusal("nothing-to-amend")
        if (!amend && !repository.staged) return refusal("nothing-to-commit")
        if (summary.includes("WIP")) {
          return refusal("hook-failed", "commit-msg: no WIP")
        }
        commits += 1
        const sha = commits.toString(16).padStart(40, "d")
        repository.staged = false
        repository.head = {
          sha,
          message:
            typeof description === "string"
              ? `${summary}\n\n${description}`
              : summary,
        }
        return { sha }
      }
      case "last_commit":
        return repository.head === null
          ? null
          : { ...repository.head, pushed: false }
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeCommitterContract(() => {
  fakeRust()
  return {
    committer: new TauriCommitter(),
    staged: STAGED,
    clean: CLEAN,
    unborn: UNBORN,
    conflicted: CONFLICTED,
    refusedMessage: { summary: "WIP tabs", description: "" },
  }
})

describe("TauriCommitter", () => {
  it("sends the message as Rust reads it, no description as null", async () => {
    const calls: unknown[] = []
    mockIPC((_command, args) => {
      calls.push(args)
      return { sha: "e".repeat(40) }
    })

    await new TauriCommitter().commit(STAGED, {
      message: { summary: "Fix", description: "" },
      amend: true,
    })

    expect(calls).toEqual([
      {
        path: STAGED,
        message: { summary: "Fix", description: null },
        amend: true,
      },
    ])
  })

  it("reports an unknown identity with git's words", async () => {
    mockIPC(() =>
      refusal("identity-unknown", "*** Please tell me who you are.")
    )

    expect(
      await new TauriCommitter().commit(STAGED, {
        message: { summary: "Fix", description: "" },
        amend: false,
      })
    ).toEqual({
      ok: false,
      error: {
        kind: "identity-unknown",
        details: "*** Please tell me who you are.",
      },
    })
  })

  it("throws invalid-response for a malformed sha or payload", async () => {
    mockIPC(() => ({ sha: "not a sha" }))
    await expect(
      new TauriCommitter().commit(STAGED, {
        message: { summary: "Fix", description: "" },
        amend: false,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })

    mockIPC(() => ({ sha: "f".repeat(40), message: 3 }))
    await expect(new TauriCommitter().lastCommit(STAGED)).rejects.toMatchObject(
      { kind: "invalid-response" }
    )
  })

  it("throws a GatewayError for a failure no commit expects", async () => {
    mockIPC(() => refusal("failed", "fatal: index file corrupt"))

    await expect(
      new TauriCommitter().commit(STAGED, {
        message: { summary: "Fix", description: "" },
        amend: false,
      })
    ).rejects.toMatchObject({
      kind: "failed",
      details: "fatal: index file corrupt",
    })
  })
})
