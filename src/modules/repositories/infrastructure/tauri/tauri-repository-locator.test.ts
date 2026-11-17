import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeRepositoryLocatorContract } from "../../application/ports/repository-locator.contract"
import { parseCloneUrl, type CloneUrl } from "../../domain/clone-url"
import {
  parseFolderPath,
  parseRepositoryPath,
  type FolderPath,
} from "../../domain/path"
import type { RepositoryDto } from "./dto"
import { TauriRepositoryLocator } from "./tauri-repository-locator"

function folder(text: string): FolderPath {
  const parsed = parseFolderPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function url(text: string): CloneUrl {
  const parsed = parseCloneUrl(text)
  if (!parsed.ok) throw new Error("fixture")
  return parsed.value.url
}

const CANOPEE: RepositoryDto = {
  path: "/Users/vous/Projets/canopee",
  name: "canopee",
  head: { kind: "branch", name: "main" },
}

/** A string argument of a command, as Rust would deserialize it. */
function argument(args: unknown, name: string): string {
  const value = commandArgument(args, name)
  if (typeof value !== "string") {
    throw new Error(`missing argument ${name}`)
  }
  return value
}

/**
 * Stands for src-tauri: the commands' arguments and answers as Rust takes
 * and gives them, over a machine holding one repository and one folder.
 */
function fakeRust(): void {
  const repositories = new Map([[CANOPEE.path, CANOPEE]])
  const occupied = new Set(["/Users/vous/Projets"])
  mockIPC((command, args) => {
    if (command === "inspect_repository") {
      const path = argument(args, "path")
      const found = [...repositories.values()].find(
        (repository) =>
          path === repository.path || path.startsWith(`${repository.path}/`)
      )
      return (
        found ??
        tauriRejection({
          kind: "not-a-repository",
          message: "git rev-parse failed",
          details: "fatal: not a git repository",
        })
      )
    }
    if (command === "clone_repository") {
      const destination = argument(args, "destination")
      if (occupied.has(destination) || repositories.has(destination)) {
        return tauriRejection({
          kind: "destination-exists",
          message: `${destination} exists and is not an empty folder`,
          details: null,
        })
      }
      const clone: RepositoryDto = {
        path: destination,
        name: destination.split("/").at(-1) ?? "",
        head: { kind: "branch", name: "main" },
      }
      repositories.set(destination, clone)
      return clone
    }
    return tauriRejection(`command ${command} not found`)
  })
}

/** Answers every command with `answer`, or rejects with it when `rejects`. */
function rustAnswers(answer: unknown, rejects = false): unknown[] {
  const calls: unknown[] = []
  mockIPC((command, args) => {
    calls.push({ command, args })
    return rejects ? tauriRejection(answer) : answer
  })
  return calls
}

afterEach(() => {
  clearMocks()
})

describeRepositoryLocatorContract(() => {
  fakeRust()
  const path = parseRepositoryPath(CANOPEE.path)
  if (path === null) throw new Error("fixture")
  return {
    locator: new TauriRepositoryLocator(),
    repository: {
      path,
      name: CANOPEE.name,
      head: CANOPEE.head,
    },
    subfolder: folder(`${CANOPEE.path}/src`),
    outside: folder("/Users/vous/Documents"),
    missing: folder("/Users/vous/Projets/archive-2019"),
    cloneable: url("https://github.com/feelbat/foret.git"),
    freeDestination: folder("/Users/vous/Projets/foret"),
    occupiedDestination: folder("/Users/vous/Projets"),
  }
})

describe("TauriRepositoryLocator", () => {
  it("sends the folder to inspect_repository", async () => {
    const calls = rustAnswers(CANOPEE)

    await new TauriRepositoryLocator().inspect(folder(`${CANOPEE.path}/src`))

    expect(calls).toEqual([
      {
        command: "inspect_repository",
        args: { path: `${CANOPEE.path}/src` },
      },
    ])
  })

  it("sends the URL and the destination to clone_repository", async () => {
    const calls = rustAnswers(CANOPEE)

    await new TauriRepositoryLocator().clone({
      url: url("git@github.com:feelbat/canopee.git"),
      destination: folder(CANOPEE.path),
    })

    expect(calls).toEqual([
      {
        command: "clone_repository",
        args: {
          url: "git@github.com:feelbat/canopee.git",
          destination: CANOPEE.path,
        },
      },
    ])
  })

  it("throws invalid-response for a malformed payload", async () => {
    rustAnswers({ path: CANOPEE.path, name: 7, head: null })

    await expect(
      new TauriRepositoryLocator().inspect(folder(CANOPEE.path))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws invalid-response for a relative path", async () => {
    rustAnswers({ ...CANOPEE, path: "canopee" })

    await expect(
      new TauriRepositoryLocator().inspect(folder(CANOPEE.path))
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("throws git-missing when there is no git to run", async () => {
    rustAnswers({ kind: "git-missing", message: "no git", details: null }, true)

    await expect(
      new TauriRepositoryLocator().inspect(folder(CANOPEE.path))
    ).rejects.toMatchObject({ kind: "git-missing" })
  })

  it.each(["auth-failed", "network", "invalid-url"] as const)(
    "returns a clone that failed with %s as a value, with git's words",
    async (kind) => {
      rustAnswers(
        { kind, message: "git clone failed", details: "fatal: x" },
        true
      )

      expect(
        await new TauriRepositoryLocator().clone({
          url: url("https://github.com/feelbat/prive.git"),
          destination: folder("/Users/vous/Projets/prive"),
        })
      ).toEqual({ ok: false, error: { kind, details: "fatal: x" } })
    }
  )

  it("throws a clone that failed otherwise, keeping git's words", async () => {
    rustAnswers(
      {
        kind: "failed",
        message: "git clone failed",
        details: "fatal: early EOF",
      },
      true
    )

    await expect(
      new TauriRepositoryLocator().clone({
        url: url("https://github.com/feelbat/canopee.git"),
        destination: folder("/Users/vous/Projets/canopee-2"),
      })
    ).rejects.toMatchObject({ kind: "failed", details: "fatal: early EOF" })
  })
})
