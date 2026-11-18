import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { tauriRejection } from "@/test/tauri-ipc"

import { describeFileOpenerContract } from "../../application/ports/file-opener.contract"
import { TauriFileOpener } from "./tauri-file-opener"

const LANTERNE = fictionalRepository("lanterne")

afterEach(() => {
  clearMocks()
})

describeFileOpenerContract(() => {
  mockIPC((command) =>
    command === "open_file"
      ? null
      : tauriRejection(`unknown command ${command}`)
  )
  return {
    opener: new TauriFileOpener(),
    repository: LANTERNE,
    file: "package.json",
  }
})

describe("TauriFileOpener", () => {
  it("sends the file as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriFileOpener().open(LANTERNE, "docs/guide-en.md")

    expect(calls).toEqual([
      {
        command: "open_file",
        args: { path: LANTERNE, file: "docs/guide-en.md" },
      },
    ])
  })

  it("throws not-found for a file outside the work tree", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "not-found",
        message: "../secret is outside the work tree",
        details: null,
      })
    )

    await expect(
      new TauriFileOpener().open(LANTERNE, "../secret")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ opened: true }))

    await expect(
      new TauriFileOpener().open(LANTERNE, "package.json")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
