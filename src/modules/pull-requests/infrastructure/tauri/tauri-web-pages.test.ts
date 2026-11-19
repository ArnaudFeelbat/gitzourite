import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeWebPagesContract } from "../../application/ports/web-pages.contract"
import { TauriWebPages } from "./tauri-web-pages"

const REFUSED = {
  kind: "refused-url",
  message: "only an https:// URL to a host is opened",
  details: null,
}

afterEach(() => {
  clearMocks()
})

describeWebPagesContract(() => {
  const opened: string[] = []
  // Rust's rule, for the URLs the contract tries.
  mockIPC((command, args) => {
    if (command !== "open_url") {
      return tauriRejection(`unknown command ${command}`)
    }
    const url = commandArgument(args, "url")
    if (
      typeof url !== "string" ||
      !url.startsWith("https://") ||
      url.includes("@")
    ) {
      return tauriRejection(REFUSED)
    }
    opened.push(url)
    return null
  })
  return { pages: new TauriWebPages(), opened: () => opened }
})

describe("TauriWebPages", () => {
  it("asks Rust to open the URL", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriWebPages().open("https://ci.example.com/build")

    expect(calls).toEqual([
      { command: "open_url", args: { url: "https://ci.example.com/build" } },
    ])
  })

  it("throws rejected for a URL Rust refuses", async () => {
    mockIPC(() => tauriRejection(REFUSED))

    await expect(
      new TauriWebPages().open("http://ci.example.com")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "rejected" })
  })

  it("throws failed when no browser opened", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "failed",
        message: "the browser could not be opened",
        details: null,
      })
    )

    await expect(
      new TauriWebPages().open("https://ci.example.com")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "failed" })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ opened: true }))

    await expect(
      new TauriWebPages().open("https://ci.example.com")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
