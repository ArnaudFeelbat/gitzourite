import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { branch, fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeBranchCatalogContract } from "../../application/ports/branch-catalog.contract"
import type { BranchListDto } from "./dto"
import { TauriBranchCatalog } from "./tauri-branch-catalog"

const CANOPEE = fictionalRepository("canopee")
const EMPTY = fictionalRepository("brouillon")
const TIP = "a".repeat(40)
const OTHER = "b".repeat(40)

const LIST: BranchListDto = {
  local: [
    {
      name: "feat/x",
      tip: TIP,
      head: false,
      upstream: {
        remote: "origin",
        name: "feat/x",
        gone: false,
        ahead: 1,
        behind: 3,
      },
    },
    {
      name: "fix/old",
      tip: OTHER,
      head: false,
      upstream: {
        remote: "origin",
        name: "fix/old",
        gone: true,
        ahead: 0,
        behind: 0,
      },
    },
    { name: "main", tip: TIP, head: true, upstream: null },
  ],
  remote: [{ remote: "origin", name: "feat/x", tip: OTHER }],
}

/** Stands for src-tauri: answers `list_branches` with `answer` for canopee. */
function fakeRust(answer: unknown = LIST): void {
  mockIPC((command, args) => {
    if (command !== "list_branches") {
      return tauriRejection(`unknown command ${command}`)
    }
    return commandArgument(args, "path") === CANOPEE
      ? answer
      : { local: [], remote: [] }
  })
}

afterEach(() => {
  clearMocks()
})

describeBranchCatalogContract(() => {
  fakeRust()
  return {
    catalog: new TauriBranchCatalog(),
    repository: CANOPEE,
    headBranch: branch("main"),
    tracking: { name: branch("feat/x"), ahead: 1, behind: 3 },
    gone: branch("fix/old"),
    remote: { remote: "origin", name: branch("feat/x") },
    empty: EMPTY,
  }
})

describe("TauriBranchCatalog", () => {
  it("throws invalid-response for a malformed payload", async () => {
    fakeRust({ local: "nope" })

    await expect(new TauriBranchCatalog().list(CANOPEE)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })

  it("throws invalid-response for a branch name git would refuse", async () => {
    fakeRust({
      ...LIST,
      remote: [{ remote: "origin", name: "a..b", tip: TIP }],
    })

    await expect(new TauriBranchCatalog().list(CANOPEE)).rejects.toMatchObject({
      kind: "invalid-response",
    })
  })

  it("turns a failure into a GatewayError, with git's words", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "not-a-repository",
        message: "git for-each-ref failed",
        details: "fatal: not a git repository",
      })
    )

    await expect(new TauriBranchCatalog().list(CANOPEE)).rejects.toMatchObject({
      kind: "not-found",
      details: "fatal: not a git repository",
    })
  })
})
