import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeGitHubAccountContract } from "../../application/ports/github-account.contract"
import { describeGitHubTokenSourceContract } from "../../application/ports/github-token-source.contract"
import { parseGitHubToken } from "../../domain/credentials"
import { TauriGitHubCredentials } from "./tauri-github-credentials"

const GH_TOKEN = parseGitHubToken("gho_fromGh")
if (GH_TOKEN === null) throw new Error("fixture")

afterEach(() => {
  clearMocks()
})

/**
 * Answers the token commands as src-tauri/src/github/token.rs does, `gh`
 * logged in with `gh` or not, the Keychain in memory.
 */
function fakeRust(gh: string | null): void {
  let keychain: string | null = null
  mockIPC((command, args) => {
    switch (command) {
      case "github_token":
        if (gh !== null) return { token: gh, source: "gh" }
        return keychain === null
          ? null
          : { token: keychain, source: "keychain" }
      case "save_github_token": {
        const token = commandArgument(args, "token")
        const trimmed = typeof token === "string" ? token.trim() : ""
        if (trimmed === "" || /\s/.test(trimmed)) {
          return tauriRejection({
            kind: "invalid-token",
            message: "the GitHub token holds spaces or control characters",
            details: null,
          })
        }
        keychain = trimmed
        return null
      }
      case "forget_github_token":
        keychain = null
        return null
      default:
        return tauriRejection(`unknown command ${command}`)
    }
  })
}

// mockIPC is global: each getter sets Rust up for the one adapter a test
// reads, when it reads it.
describeGitHubAccountContract(() => ({
  get signedOut() {
    fakeRust(null)
    return new TauriGitHubCredentials()
  },
  get throughGh() {
    fakeRust(GH_TOKEN)
    return new TauriGitHubCredentials()
  },
}))

describeGitHubTokenSourceContract(() => ({
  get signedIn() {
    fakeRust(GH_TOKEN)
    return new TauriGitHubCredentials()
  },
  token: GH_TOKEN,
  get signedOut() {
    fakeRust(null)
    return new TauriGitHubCredentials()
  },
}))

describe("TauriGitHubCredentials", () => {
  it("sends the pasted token as Rust reads it", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriGitHubCredentials().save("ghp_pasted")

    expect(calls).toEqual([
      { command: "save_github_token", args: { token: "ghp_pasted" } },
    ])
  })

  it("throws failed with the Keychain's words when it is locked", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "keychain-failed",
        message: "the Keychain refused to store the token",
        details: "errSecInteractionNotAllowed",
      })
    )

    await expect(
      new TauriGitHubCredentials().save("ghp_pasted")
    ).rejects.toMatchObject({
      name: "GatewayError",
      kind: "failed",
      details: "errSecInteractionNotAllowed",
    })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ token: 42, source: "gh" }))

    await expect(new TauriGitHubCredentials().signIn()).rejects.toMatchObject({
      name: "GatewayError",
      kind: "invalid-response",
    })
  })

  it("throws invalid-response for a token no GitHub token looks like", async () => {
    mockIPC(() => ({ token: "gho with spaces", source: "gh" }))

    await expect(new TauriGitHubCredentials().token()).rejects.toMatchObject({
      kind: "invalid-response",
    })
  })
})
