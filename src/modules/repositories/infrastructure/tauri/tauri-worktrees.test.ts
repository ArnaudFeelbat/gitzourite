import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { parseBranchName, type BranchName } from "@/shared/domain"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeWorktreesContract } from "../../application/ports/worktrees.contract"
import {
  parseFolderPath,
  parseRepositoryPath,
  type FolderPath,
  type RepositoryPath,
} from "../../domain/path"
import type { RepositoryDto, WorktreeDto } from "./dto"
import { TauriWorktrees } from "./tauri-worktrees"

const REPOSITORY = "/Users/vous/Projets/canopee"
const COMMIT = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
const PROJECTS = "/Users/vous/Projets"

function folder(text: string): FolderPath {
  const parsed = parseFolderPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function repositoryPath(text: string): RepositoryPath {
  const parsed = parseRepositoryPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function branch(text: string): BranchName {
  const parsed = parseBranchName(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

/** A string field of an object argument, as Rust would deserialize it. */
function field(value: unknown, name: string): string | undefined {
  const found = commandArgument(value, name)
  return typeof found === "string" ? found : undefined
}

function refusal(kind: string): never {
  return tauriRejection({
    kind,
    message: "git worktree add failed",
    details: null,
  })
}

/** What src-tauri holds behind the fake commands, for the fixture to change. */
interface FakeRust {
  /** The work trees whose files git would not remove without `--force`. */
  readonly dirty: Set<string>
}

/**
 * Stands for src-tauri: `list_worktrees`, `add_worktree` and
 * `remove_worktree` as Rust takes and answers them, over a repository on
 * `main` with a branch `feat/x`.
 */
function fakeRust(): FakeRust {
  const worktrees: WorktreeDto[] = [{ path: REPOSITORY, branch: "main" }]
  const branches = new Set(["main", "feat/x"])
  const occupied = new Set([PROJECTS])
  const dirty = new Set<string>()
  mockIPC((command, args) => {
    if (command === "list_worktrees") {
      return worktrees
    }
    if (command === "remove_worktree") {
      const worktree = field(args, "worktree") ?? ""
      const index = worktrees.findIndex((tree) => tree.path === worktree)
      if (index <= 0) {
        return tauriRejection({
          kind: index === 0 ? "failed" : "not-found",
          message: "git worktree remove failed",
          details: null,
        })
      }
      if (dirty.has(worktree) && commandArgument(args, "force") !== true) {
        return refusal("worktree-dirty")
      }
      worktrees.splice(index, 1)
      occupied.delete(worktree)
      return null
    }
    if (command !== "add_worktree") {
      return tauriRejection(`command ${command} not found`)
    }
    const destination = field(args, "destination") ?? ""
    const start = commandArgument(args, "start")
    const kind = field(start, "kind")
    const name = field(start, "branch") ?? null
    if (occupied.has(destination)) {
      return refusal("destination-exists")
    }
    if (kind === "branch" && worktrees.some((tree) => tree.branch === name)) {
      return refusal("current-branch")
    }
    if (kind === "new-branch" && name !== null && branches.has(name)) {
      return refusal("branch-exists")
    }
    if (name !== null) {
      branches.add(name)
    }
    worktrees.push({ path: destination, branch: name })
    occupied.add(destination)
    const added: RepositoryDto = {
      path: destination,
      name: destination.split("/").at(-1) ?? "",
      head:
        name === null
          ? { kind: "detached", sha: field(start, "commit") ?? "" }
          : { kind: "branch", name },
    }
    return added
  })
  return { dirty }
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

describeWorktreesContract(() => {
  const rust = fakeRust()
  return {
    worktrees: new TauriWorktrees(),
    repository: repositoryPath(REPOSITORY),
    checkedOut: branch("main"),
    free: branch("feat/x"),
    unused: branch("feat/nouveau"),
    commit: COMMIT,
    freeDestinations: [
      folder(`${PROJECTS}/canopee-feat-x`),
      folder(`${PROJECTS}/canopee-2`),
    ],
    occupiedDestination: folder(PROJECTS),
    makeDirty: (worktree) => {
      rust.dirty.add(worktree)
    },
  }
})

describe("TauriWorktrees", () => {
  it("sends the repository, the destination and the start to add_worktree", async () => {
    const calls = rustAnswers({
      path: `${PROJECTS}/wt`,
      name: "wt",
      head: { kind: "branch", name: "feat/y" },
    })

    await new TauriWorktrees().add({
      repository: repositoryPath(REPOSITORY),
      destination: folder(`${PROJECTS}/wt`),
      start: { kind: "new-branch", branch: branch("feat/y"), commit: COMMIT },
    })

    expect(calls).toEqual([
      {
        command: "add_worktree",
        args: {
          path: REPOSITORY,
          destination: `${PROJECTS}/wt`,
          start: { kind: "new-branch", branch: "feat/y", commit: COMMIT },
        },
      },
    ])
  })

  it.each([
    ["invalid-branch-name", "invalid-branch-name"],
    ["not-found", "start-missing"],
  ] as const)(
    "returns a refusal of %s as %s, with git's words",
    async (rust, kind) => {
      rustAnswers({ kind: rust, message: "x", details: "fatal: x" }, true)

      expect(
        await new TauriWorktrees().add({
          repository: repositoryPath(REPOSITORY),
          destination: folder(`${PROJECTS}/wt`),
          start: { kind: "detached", commit: COMMIT },
        })
      ).toEqual({ ok: false, error: { kind, details: "fatal: x" } })
    }
  )

  it("throws an add that failed otherwise, keeping git's words", async () => {
    rustAnswers({ kind: "failed", message: "x", details: "fatal: y" }, true)

    await expect(
      new TauriWorktrees().add({
        repository: repositoryPath(REPOSITORY),
        destination: folder(`${PROJECTS}/wt`),
        start: { kind: "detached", commit: COMMIT },
      })
    ).rejects.toMatchObject({ kind: "failed", details: "fatal: y" })
  })

  it("throws invalid-response for a malformed list", async () => {
    rustAnswers([{ path: REPOSITORY, branch: 7 }])

    await expect(
      new TauriWorktrees().list(repositoryPath(REPOSITORY))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws invalid-response for a work tree with a relative path", async () => {
    rustAnswers([{ path: "canopee", branch: null }])

    await expect(
      new TauriWorktrees().list(repositoryPath(REPOSITORY))
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("throws invalid-response for a malformed added repository", async () => {
    rustAnswers({ path: `${PROJECTS}/wt`, name: 7, head: null })

    await expect(
      new TauriWorktrees().add({
        repository: repositoryPath(REPOSITORY),
        destination: folder(`${PROJECTS}/wt`),
        start: { kind: "detached", commit: COMMIT },
      })
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("sends the repository, the work tree and force to remove_worktree", async () => {
    const calls = rustAnswers(null)

    expect(
      await new TauriWorktrees().remove({
        repository: repositoryPath(REPOSITORY),
        worktree: repositoryPath(`${PROJECTS}/wt`),
        force: true,
      })
    ).toEqual({ ok: true, value: null })
    expect(calls).toEqual([
      {
        command: "remove_worktree",
        args: { path: REPOSITORY, worktree: `${PROJECTS}/wt`, force: true },
      },
    ])
  })

  it("returns a dirty work tree as dirty, with git's words", async () => {
    rustAnswers(
      { kind: "worktree-dirty", message: "x", details: "fatal: dirty" },
      true
    )

    expect(
      await new TauriWorktrees().remove({
        repository: repositoryPath(REPOSITORY),
        worktree: repositoryPath(`${PROJECTS}/wt`),
        force: false,
      })
    ).toEqual({ ok: false, error: { kind: "dirty", details: "fatal: dirty" } })
  })

  it("throws a removal that failed otherwise, keeping git's words", async () => {
    rustAnswers({ kind: "not-found", message: "x", details: "fatal: y" }, true)

    await expect(
      new TauriWorktrees().remove({
        repository: repositoryPath(REPOSITORY),
        worktree: repositoryPath(`${PROJECTS}/wt`),
        force: false,
      })
    ).rejects.toMatchObject({ kind: "not-found", details: "fatal: y" })
  })

  it("throws invalid-response for a removal that answers something", async () => {
    rustAnswers({ removed: true })

    await expect(
      new TauriWorktrees().remove({
        repository: repositoryPath(REPOSITORY),
        worktree: repositoryPath(`${PROJECTS}/wt`),
        force: false,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws git-missing when the list cannot run git", async () => {
    rustAnswers({ kind: "git-missing", message: "no git", details: null }, true)

    await expect(
      new TauriWorktrees().list(repositoryPath(REPOSITORY))
    ).rejects.toMatchObject({ kind: "git-missing" })
  })
})
