import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch, fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeBranchOperationsContract } from "../../application/ports/branch-operations.contract"
import type { ResetRequest } from "../../domain/operations"
import { TauriBranchOperations } from "./tauri-branch-operations"

const CANOPEE = fictionalRepository("canopee")
const STOPPED = fictionalRepository("chantier")
const REVIEW = fictionalRepository("canopee-revue")
const COMMIT = parseCommitSha("c".repeat(40))
const OVERWRITING_COMMIT = parseCommitSha("d".repeat(40))
const FROM = "e".repeat(40)
const TO = "f".repeat(40)
const UNCHANGED = { kind: "unchanged" }

function refusal(kind: string, details: string | null = `fatal: ${kind}`) {
  return tauriRejection({ kind, message: "git failed", details })
}

/** What Rust answers a checkout in a repository with a merge stopped. */
function mergeInProgress() {
  return tauriRejection({
    kind: "operation-in-progress",
    message: "Merge is in progress",
    details: null,
    operation: "merge",
  })
}

/** Where a remote target points, and what Rust answers for it. */
function checkout(target: unknown) {
  const kind = commandArgument(target, "kind")
  const name = commandArgument(target, "name")
  if (name === "feat/conflit") {
    return refusal(
      "would-overwrite",
      "error: Your local changes to the following files would be overwritten by checkout"
    )
  }
  if (kind === "remote" && name === "develop") {
    return refusal("branch-exists")
  }
  if (kind === "remote" && name === "feat/remote") {
    return { branch: "feat/remote", created: true, update: UNCHANGED }
  }
  if (kind === "remote" && name === "feat/tracked") {
    return { branch: "feat/mine", created: false, update: UNCHANGED }
  }
  if (kind === "remote" && name === "feat/behind") {
    return {
      branch: "feat/behind",
      created: false,
      update: { kind: "fast-forwarded", from: FROM, to: TO, commits: 2 },
    }
  }
  if (kind === "remote" && name === "feat/diverged") {
    return {
      branch: "feat/diverged",
      created: false,
      update: { kind: "diverged", ahead: 1, behind: 3 },
    }
  }
  if (kind === "remote" && name === "feat/touched") {
    return {
      branch: "feat/touched",
      created: false,
      update: {
        kind: "fast-forward-refused",
        details:
          "error: Your local changes to the following files would be overwritten by merge:",
      },
    }
  }
  return { branch: name, created: false, update: UNCHANGED }
}

function create(args: unknown) {
  const name = commandArgument(args, "name")
  if (name === "main") return refusal("branch-exists")
  if (name === "feat/conflit") return refusal("would-overwrite")
  return null
}

function remove(args: unknown) {
  const name = commandArgument(args, "name")
  if (name === "develop") return refusal("current-branch", null)
  if (name === "feat/revue") {
    return tauriRejection({
      kind: "checked-out-elsewhere",
      message: "feat/revue is checked out in another work tree",
      details: null,
      worktree: REVIEW,
    })
  }
  if (name === "feat/unmerged" && commandArgument(args, "force") !== true) {
    return refusal("not-fully-merged")
  }
  return null
}

function reset(args: unknown) {
  if (commandArgument(args, "path") === STOPPED) {
    return refusal("operation-in-progress")
  }
  if (commandArgument(args, "branch") !== "develop") {
    return refusal("head-moved", null)
  }
  return commandArgument(args, "sha")
}

const EXISTING = ["main", "develop", "feat/merged", "feat/unmerged"]

function rename(args: unknown) {
  const newName = commandArgument(args, "newName")
  return typeof newName === "string" && EXISTING.includes(newName)
    ? refusal("branch-exists")
    : null
}

function setUpstream(args: unknown) {
  const upstream = commandArgument(args, "upstream")
  if (
    upstream === null ||
    commandArgument(upstream, "name") === "feat/remote"
  ) {
    return null
  }
  return refusal("not-found")
}

/** Stands for src-tauri: one answer per branch name, as git would give. */
function fakeRust(): void {
  mockIPC((command, args) => {
    switch (command) {
      case "checkout_branch":
        return commandArgument(args, "path") === STOPPED
          ? mergeInProgress()
          : checkout(commandArgument(args, "target"))
      case "checkout_commit":
        if (commandArgument(args, "path") === STOPPED) {
          return mergeInProgress()
        }
        return commandArgument(args, "sha") === OVERWRITING_COMMIT
          ? refusal(
              "would-overwrite",
              "error: Your local changes to the following files would be overwritten by checkout"
            )
          : commandArgument(args, "sha")
      case "create_branch":
        return create(args)
      case "delete_branch":
        return remove(args)
      case "reset_branch":
        return reset(args)
      case "rename_branch":
        return rename(args)
      case "set_upstream":
        return setUpstream(args)
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

afterEach(() => {
  clearMocks()
})

describeBranchOperationsContract(() => {
  fakeRust()
  const from = parseCommitSha(FROM)
  const to = parseCommitSha(TO)
  if (
    COMMIT === null ||
    OVERWRITING_COMMIT === null ||
    from === null ||
    to === null
  )
    throw new Error("fixture")
  return {
    operations: new TauriBranchOperations(),
    repository: CANOPEE,
    local: branch("main"),
    untracked: { remote: "origin", name: branch("feat/remote") },
    tracked: {
      remote: "origin",
      name: branch("feat/tracked"),
      local: branch("feat/mine"),
    },
    behind: {
      remote: "origin",
      name: branch("feat/behind"),
      local: branch("feat/behind"),
      from,
      to,
      commits: 2,
    },
    diverged: {
      remote: "origin",
      name: branch("feat/diverged"),
      local: branch("feat/diverged"),
      ahead: 1,
      behind: 3,
    },
    overwritingUpdate: {
      remote: "origin",
      name: branch("feat/touched"),
      local: branch("feat/touched"),
    },
    shadowed: { remote: "origin", name: branch("develop") },
    overwriting: branch("feat/conflit"),
    newName: branch("feat/nouvelle"),
    overwritingNewName: branch("feat/conflit"),
    commit: COMMIT,
    overwritingCommit: OVERWRITING_COMMIT,
    merged: branch("feat/merged"),
    unmerged: branch("feat/unmerged"),
    current: branch("develop"),
    elsewhere: { branch: branch("feat/revue"), worktree: REVIEW },
    stopped: STOPPED,
  }
})

describe("TauriBranchOperations", () => {
  it("sends the target, the start and the force flag as Rust reads them", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return command === "checkout_branch"
        ? { branch: "feat/x", created: true, update: UNCHANGED }
        : null
    })
    const operations = new TauriBranchOperations()

    await operations.checkout(CANOPEE, {
      kind: "remote",
      remote: "origin",
      name: branch("feat/x"),
    })
    await operations.create(CANOPEE, {
      name: branch("feat/y"),
      start: { kind: "remote", remote: "origin", name: branch("main") },
      checkout: true,
    })
    await operations.delete(CANOPEE, { name: branch("feat/y"), force: true })

    expect(calls).toEqual([
      {
        command: "checkout_branch",
        args: {
          path: CANOPEE,
          target: { kind: "remote", remote: "origin", name: "feat/x" },
        },
      },
      {
        command: "create_branch",
        args: {
          path: CANOPEE,
          name: "feat/y",
          start: { kind: "remote", remote: "origin", name: "main" },
          checkout: true,
        },
      },
      {
        command: "delete_branch",
        args: { path: CANOPEE, name: "feat/y", force: true },
      },
    ])
  })

  it("maps git's refusals of a new branch to the domain's", async () => {
    mockIPC(() => refusal("invalid-branch-name"))
    const operations = new TauriBranchOperations()

    expect(
      await operations.create(CANOPEE, {
        name: branch("feat/z"),
        start: { kind: "head" },
        checkout: false,
      })
    ).toMatchObject({ ok: false, error: { kind: "invalid-name" } })

    mockIPC(() => refusal("not-found"))
    expect(
      await operations.create(CANOPEE, {
        name: branch("feat/z"),
        start: { kind: "head" },
        checkout: false,
      })
    ).toMatchObject({ ok: false, error: { kind: "start-not-found" } })
  })

  it("reads a refusal to leave an operation or unmerged files behind", async () => {
    const operations = new TauriBranchOperations()
    const main = { kind: "local", name: branch("main") } as const
    if (COMMIT === null) throw new Error("fixture")

    mockIPC(() =>
      refusal("operation-in-progress", "fatal: cannot switch branch")
    )
    expect(await operations.checkout(CANOPEE, main)).toEqual({
      ok: false,
      error: {
        kind: "operation-in-progress",
        operation: null,
        details: "fatal: cannot switch branch",
      },
    })

    mockIPC(() => refusal("unmerged-files", null))
    expect(await operations.checkout(CANOPEE, main)).toEqual({
      ok: false,
      error: { kind: "unmerged-files", details: null },
    })
    expect(await operations.checkoutCommit(CANOPEE, COMMIT)).toEqual({
      ok: false,
      error: { kind: "unmerged-files", details: null },
    })
  })

  it("throws invalid-response for a malformed payload", async () => {
    const operations = new TauriBranchOperations()
    const main = { kind: "local", name: branch("main") } as const

    for (const malformed of [
      { branch: 3 },
      // An answer from before the update was reported.
      { branch: "main", created: false },
      { branch: "main", created: false, update: { kind: "merged" } },
      {
        branch: "main",
        created: false,
        update: { kind: "fast-forwarded", from: "abc", to: TO, commits: 1 },
      },
      {
        branch: "main",
        created: false,
        update: { kind: "diverged", ahead: -1, behind: 2 },
      },
    ]) {
      mockIPC(() => malformed)
      await expect(operations.checkout(CANOPEE, main)).rejects.toMatchObject({
        name: "GatewayError",
        kind: "invalid-response",
      })
    }
  })

  it("sends the commit of a detached checkout as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return "c".repeat(40)
    })
    if (COMMIT === null) throw new Error("fixture")

    await new TauriBranchOperations().checkoutCommit(CANOPEE, COMMIT)

    expect(calls).toEqual([
      { command: "checkout_commit", args: { path: CANOPEE, sha: COMMIT } },
    ])
  })

  it("throws invalid-response for a detached checkout answering no commit id", async () => {
    mockIPC(() => "HEAD")
    if (COMMIT === null) throw new Error("fixture")

    await expect(
      new TauriBranchOperations().checkoutCommit(CANOPEE, COMMIT)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })

    mockIPC(() => ({ sha: COMMIT }))
    await expect(
      new TauriBranchOperations().checkoutCommit(CANOPEE, COMMIT)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("sends a reset as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return "c".repeat(40)
    })
    if (COMMIT === null) throw new Error("fixture")

    await new TauriBranchOperations().reset(CANOPEE, {
      branch: branch("develop"),
      target: COMMIT,
      mode: "mixed",
    })

    expect(calls).toEqual([
      {
        command: "reset_branch",
        args: { path: CANOPEE, branch: "develop", sha: COMMIT, mode: "mixed" },
      },
    ])
  })

  it("maps unmerged files to a reset's failure, and throws for another", async () => {
    if (COMMIT === null) throw new Error("fixture")
    const request: ResetRequest = {
      branch: branch("develop"),
      target: COMMIT,
      mode: "hard",
    }
    mockIPC(() => refusal("unmerged-files"))

    expect(
      await new TauriBranchOperations().reset(CANOPEE, request)
    ).toMatchObject({ ok: false, error: { kind: "unmerged-files" } })

    mockIPC(() => refusal("not-found"))
    await expect(
      new TauriBranchOperations().reset(CANOPEE, request)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("throws invalid-response for a reset answering no commit id", async () => {
    mockIPC(() => "HEAD")
    if (COMMIT === null) throw new Error("fixture")

    await expect(
      new TauriBranchOperations().reset(CANOPEE, {
        branch: branch("develop"),
        target: COMMIT,
        mode: "soft",
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("sends a rename and an upstream as Rust reads them", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })
    const operations = new TauriBranchOperations()

    await operations.rename(CANOPEE, {
      name: branch("feat/x"),
      newName: branch("feat/y"),
    })
    await operations.setUpstream(CANOPEE, {
      branch: branch("feat/y"),
      upstream: { remote: "origin", name: branch("feat/z") },
    })
    await operations.setUpstream(CANOPEE, {
      branch: branch("feat/y"),
      upstream: null,
    })

    expect(calls).toEqual([
      {
        command: "rename_branch",
        args: { path: CANOPEE, name: "feat/x", newName: "feat/y" },
      },
      {
        command: "set_upstream",
        args: {
          path: CANOPEE,
          name: "feat/y",
          upstream: { remote: "origin", name: "feat/z" },
        },
      },
      {
        command: "set_upstream",
        args: { path: CANOPEE, name: "feat/y", upstream: null },
      },
    ])
  })

  it("maps git's refusal of a new name to invalid-name", async () => {
    mockIPC(() => refusal("invalid-branch-name"))

    expect(
      await new TauriBranchOperations().rename(CANOPEE, {
        name: branch("feat/x"),
        newName: branch("feat/y"),
      })
    ).toMatchObject({ ok: false, error: { kind: "invalid-name" } })
  })

  it("throws invalid-response for a rename or an upstream answering something", async () => {
    mockIPC(() => ({ renamed: true }))
    const operations = new TauriBranchOperations()

    await expect(
      operations.rename(CANOPEE, {
        name: branch("feat/x"),
        newName: branch("feat/y"),
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
    await expect(
      operations.setUpstream(CANOPEE, {
        branch: branch("feat/x"),
        upstream: null,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws a GatewayError for a failure no operation expects", async () => {
    mockIPC(() => refusal("not-found"))

    await expect(
      new TauriBranchOperations().delete(CANOPEE, {
        name: branch("gone"),
        force: false,
      })
    ).rejects.toMatchObject({ kind: "not-found" })
  })

  it("keeps git's words when it refused a branch checked out elsewhere before the app named the work tree", async () => {
    mockIPC(() => refusal("checked-out-elsewhere"))

    expect(
      await new TauriBranchOperations().delete(CANOPEE, {
        name: branch("feat/x"),
        force: false,
      })
    ).toEqual({
      ok: false,
      error: {
        kind: "checked-out-elsewhere",
        worktree: null,
        details: "fatal: checked-out-elsewhere",
      },
    })
  })

  it("refuses a work tree Rust names by a relative path", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "checked-out-elsewhere",
        message: "git failed",
        details: null,
        worktree: "canopee-revue",
      })
    )

    await expect(
      new TauriBranchOperations().delete(CANOPEE, {
        name: branch("feat/x"),
        force: false,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
