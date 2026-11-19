import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { branch, fictionalRepository } from "@/test/branches"
import { commitSha } from "@/test/integration"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeHistoryRewriterContract } from "../../application/ports/history-rewriter.contract"
import { TauriHistoryRewriter } from "./tauri-history-rewriter"

const GITZOURITE = fictionalRepository("gitzourite")
const PUSHED = fictionalRepository("canopee")
const DETACHED = fictionalRepository("lanterne")
const BUSY = fictionalRepository("atelier")
const LINEAR = fictionalRepository("brouillon")
const HEAD = "1".repeat(40)
const BELOW = "2".repeat(40)
const OFF_BRANCH = "3".repeat(40)
const BEHIND_MERGE = "4".repeat(40)
const ROOT = "5".repeat(40)
const ABOVE_ROOT = "6".repeat(40)
const NEW_TIP = "c".repeat(40)
const MESSAGE = { summary: "Say it better", description: "" }

function refusal(kind: string, details: string | null = null) {
  return tauriRejection({ kind, message: "rewrite refused", details })
}

/** Fails as Rust does for a commit it refuses to rewrite. */
function refuse(args: unknown): void {
  switch (commandArgument(args, "path")) {
    case DETACHED:
      return refusal("detached-head")
    case BUSY:
      return refusal("operation-in-progress")
    default:
      break
  }
  switch (commandArgument(args, "commit")) {
    case OFF_BRANCH:
      return refusal("not-on-branch")
    case BEHIND_MERGE:
      return refusal("merge-in-range")
    default:
      return undefined
  }
}

/** Fails as Rust does for a drop or a move it refuses before rebasing. */
function refuseRebase(args: unknown): void {
  if (commandArgument(args, "path") === PUSHED) {
    return refusal("dirty-working-tree")
  }
  const commit = commandArgument(args, "commit")
  return commit === ROOT || commit === ABOVE_ROOT
    ? refusal("root-commit")
    : undefined
}

function answer(command: string, args: unknown) {
  refuse(args)
  switch (command) {
    case "drop_commit":
    case "move_commit_down":
      refuseRebase(args)
      return commandArgument(args, "path") === GITZOURITE &&
        commandArgument(args, "branch") !== "develop"
        ? refusal("head-moved")
        : { kind: "done", head: NEW_TIP }
    case "rewrite_target":
      return {
        message: "Read the refs\n\nOnce per tab.",
        pushed: commandArgument(args, "path") === PUSHED,
      }
    case "reword_commit":
      return commandArgument(args, "path") === GITZOURITE &&
        commandArgument(args, "branch") !== "develop"
        ? refusal("head-moved")
        : NEW_TIP
    default:
      return tauriRejection(`unknown command ${command}`)
  }
}

afterEach(() => {
  clearMocks()
})

describeHistoryRewriterContract(() => {
  mockIPC(answer)
  return {
    rewriter: new TauriHistoryRewriter(),
    repository: GITZOURITE,
    branch: branch("develop"),
    head: commitSha(HEAD),
    below: commitSha(BELOW),
    offBranch: commitSha(OFF_BRANCH),
    behindMerge: commitSha(BEHIND_MERGE),
    pushed: {
      repository: PUSHED,
      branch: branch("feat/onglets"),
      commit: commitSha(HEAD),
    },
    detached: { repository: DETACHED, commit: commitSha(HEAD) },
    busy: {
      repository: BUSY,
      branch: branch("develop"),
      commit: commitSha(HEAD),
    },
    linear: {
      repository: LINEAR,
      branch: branch("main"),
      root: commitSha(ROOT),
      aboveRoot: commitSha(ABOVE_ROOT),
    },
    dirty: {
      repository: PUSHED,
      branch: branch("feat/onglets"),
      commit: commitSha(HEAD),
    },
  }
})

describe("TauriHistoryRewriter", () => {
  it("sends the request as Rust reads it, an empty description as none", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return NEW_TIP
    })

    await new TauriHistoryRewriter().reword(GITZOURITE, {
      branch: branch("develop"),
      commit: commitSha(BELOW),
      message: MESSAGE,
    })

    expect(calls).toEqual([
      {
        command: "reword_commit",
        args: {
          path: GITZOURITE,
          branch: "develop",
          commit: BELOW,
          message: { summary: "Say it better", description: null },
        },
      },
    ])
  })

  it("answers an unknown identity as an outcome, with git's words", async () => {
    mockIPC(() => refusal("identity-unknown", "Please tell me who you are."))

    expect(
      await new TauriHistoryRewriter().reword(GITZOURITE, {
        branch: branch("develop"),
        commit: commitSha(HEAD),
        message: MESSAGE,
      })
    ).toEqual({
      ok: false,
      error: {
        kind: "identity-unknown",
        details: "Please tell me who you are.",
      },
    })
  })

  it("throws a GatewayError for a failure no rewrite expects", async () => {
    mockIPC(() => refusal("not-found"))

    await expect(
      new TauriHistoryRewriter().rewriteTarget(GITZOURITE, commitSha(HEAD))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC((command) =>
      command === "rewrite_target" ? { message: 42, pushed: true } : "not a sha"
    )
    const rewriter = new TauriHistoryRewriter()

    await expect(
      rewriter.rewriteTarget(GITZOURITE, commitSha(HEAD))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
    await expect(
      rewriter.reword(GITZOURITE, {
        branch: branch("develop"),
        commit: commitSha(HEAD),
        message: MESSAGE,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("sends a drop and a move as Rust reads them", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return { kind: "done", head: NEW_TIP }
    })
    const rewriter = new TauriHistoryRewriter()
    const request = { branch: branch("develop"), commit: commitSha(BELOW) }

    await rewriter.drop(GITZOURITE, request)
    await rewriter.moveDown(GITZOURITE, request)

    const args = { path: GITZOURITE, branch: "develop", commit: BELOW }
    expect(calls).toEqual([
      { command: "drop_commit", args },
      { command: "move_commit_down", args },
    ])
  })

  it("answers a rebase stopped on conflicts as an outcome", async () => {
    mockIPC(() => ({
      kind: "conflicted",
      conflicts: [{ path: "shared.txt", kind: "both-modified" }],
    }))

    expect(
      await new TauriHistoryRewriter().moveDown(GITZOURITE, {
        branch: branch("develop"),
        commit: commitSha(HEAD),
      })
    ).toEqual({
      ok: true,
      value: {
        kind: "conflicted",
        conflicts: [{ path: "shared.txt", kind: "both-modified" }],
      },
    })
  })

  it("answers an untracked file in the way as an outcome, with git's words", async () => {
    mockIPC(() => refusal("would-overwrite", "error: untracked kept.txt"))

    expect(
      await new TauriHistoryRewriter().drop(GITZOURITE, {
        branch: branch("develop"),
        commit: commitSha(HEAD),
      })
    ).toEqual({
      ok: false,
      error: { kind: "would-overwrite", details: "error: untracked kept.txt" },
    })
  })

  it("throws a GatewayError for a failure no drop expects", async () => {
    mockIPC(() => refusal("not-found"))

    await expect(
      new TauriHistoryRewriter().drop(GITZOURITE, {
        branch: branch("develop"),
        commit: commitSha(HEAD),
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("throws invalid-response for a malformed drop or move answer", async () => {
    mockIPC((command) =>
      command === "drop_commit"
        ? { kind: "done", head: "not a sha" }
        : { kind: "moved" }
    )
    const rewriter = new TauriHistoryRewriter()
    const request = { branch: branch("develop"), commit: commitSha(HEAD) }

    await expect(rewriter.drop(GITZOURITE, request)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
    await expect(rewriter.moveDown(GITZOURITE, request)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })
})
