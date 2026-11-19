import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeRepositoryOriginContract } from "../../application/ports/repository-origin.contract"
import { parseGitHubRepository } from "../../domain/github-repository"
import { TauriRepositoryOrigin } from "./tauri-repository-origin"

const GITZOURITE = fictionalRepository("gitzourite")
const ATELIER = fictionalRepository("atelier")
const OCTO_GITZOURITE = parseGitHubRepository("octo", "gitzourite")
if (OCTO_GITZOURITE === null) throw new Error("fixture")

afterEach(() => {
  clearMocks()
})

describeRepositoryOriginContract(() => {
  mockIPC((command, args) => {
    if (command !== "origin_url") {
      return tauriRejection(`unknown command ${command}`)
    }
    return commandArgument(args, "path") === GITZOURITE
      ? "git@github.com:octo/gitzourite.git"
      : null
  })
  return {
    origin: new TauriRepositoryOrigin(),
    onGitHub: { repository: GITZOURITE, gitHub: OCTO_GITZOURITE },
    withoutOrigin: ATELIER,
  }
})

describe("TauriRepositoryOrigin", () => {
  it("asks Rust for the repository's origin", async () => {
    const calls: unknown[] = []
    mockIPC((command, args) => {
      calls.push({ command, args })
      return null
    })

    await new TauriRepositoryOrigin().originOf(GITZOURITE)

    expect(calls).toEqual([
      { command: "origin_url", args: { path: GITZOURITE } },
    ])
  })

  it("reads an origin on another host", async () => {
    mockIPC(() => "https://gitlab.com/octo/gitzourite.git")

    expect(await new TauriRepositoryOrigin().originOf(GITZOURITE)).toEqual({
      kind: "other-host",
    })
  })

  it("throws not-found for a folder that is no repository", async () => {
    mockIPC(() =>
      tauriRejection({
        kind: "not-a-repository",
        message: "git remote get-url failed",
        details: "fatal: not a git repository",
      })
    )

    await expect(
      new TauriRepositoryOrigin().originOf(GITZOURITE)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })

  it("throws invalid-response for a malformed payload", async () => {
    mockIPC(() => ({ url: "git@github.com:octo/gitzourite.git" }))

    await expect(
      new TauriRepositoryOrigin().originOf(GITZOURITE)
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
