import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { tag } from "@/test/tags"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeTagCatalogContract } from "../../application/ports/tag-catalog.contract"
import type { TagListDto } from "./dto"
import { TauriTagCatalog } from "./tauri-tag-catalog"

const CANOPEE = fictionalRepository("canopee")
const EMPTY = fictionalRepository("brouillon")

const LIST: TagListDto = [
  { name: "essai-local", target: "a".repeat(40) },
  { name: "v0.1.0", target: "b".repeat(40) },
]

/** Stands for src-tauri: answers `list_tags` with `answer` for canopee. */
function fakeRust(answer: unknown = LIST): void {
  mockIPC((command, args) => {
    if (command !== "list_tags") {
      return tauriRejection(`unknown command ${command}`)
    }
    return commandArgument(args, "path") === CANOPEE ? answer : []
  })
}

afterEach(() => {
  clearMocks()
})

describeTagCatalogContract(() => {
  fakeRust()
  return {
    catalog: new TauriTagCatalog(),
    repository: CANOPEE,
    tag: tag("v0.1.0"),
    untagged: EMPTY,
  }
})

describe("TauriTagCatalog", () => {
  it("throws invalid-response for a malformed payload", async () => {
    fakeRust({ tags: "nope" })

    await expect(new TauriTagCatalog().list(CANOPEE)).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })

  it("throws invalid-response for a tag name git would refuse", async () => {
    fakeRust([{ name: "a..b", target: "a".repeat(40) }])

    await expect(new TauriTagCatalog().list(CANOPEE)).rejects.toMatchObject({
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

    await expect(new TauriTagCatalog().list(CANOPEE)).rejects.toMatchObject({
      kind: "not-found",
      details: "fatal: not a git repository",
    })
  })
})
