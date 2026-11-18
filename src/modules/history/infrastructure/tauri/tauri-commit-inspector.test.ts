import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"
import { parseRepositoryPath } from "@/modules/repositories/domain/path"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeCommitInspectorContract } from "../../application/ports/commit-inspector.contract"
import { parseCommitSha, type CommitSha } from "../../domain/commit"
import type { CommitDetailDto, FileDiffDto } from "./dto"
import { TauriCommitInspector } from "./tauri-commit-inspector"

const CANOPEE = "/Users/vous/Projets/canopee"
const SHA = "9f3c2a1e5b7d4c8f0a6e2b1d3c5f7a9e8b0d2c4f"

function repositoryPath(): RepositoryPath {
  const path = parseRepositoryPath(CANOPEE)
  if (path === null) throw new Error("fixture")
  return path
}

function sha(text: string): CommitSha {
  const parsed = parseCommitSha(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

const SIGNATURE = { name: "Léa", email: "lea@example.com", date: 1_700_000_000 }
const DETAIL: CommitDetailDto = {
  sha: SHA,
  parents: [],
  author: SIGNATURE,
  committer: SIGNATURE,
  message: "Add the logo\n\nFor the dock.",
  files: [
    {
      status: "added",
      path: "src/logo.ts",
      oldPath: null,
      additions: 1,
      deletions: 0,
    },
    {
      status: "added",
      path: "logo.png",
      oldPath: null,
      additions: null,
      deletions: null,
    },
  ],
}
const TEXT_DIFF: FileDiffDto = {
  kind: "text",
  truncated: false,
  hunks: [
    {
      header: "@@ -0,0 +1 @@",
      oldStart: 0,
      oldLines: 0,
      newStart: 1,
      newLines: 1,
      lines: [
        {
          kind: "addition",
          content: "export const logo = 1",
          oldNumber: null,
          newNumber: 1,
          noNewline: true,
        },
      ],
    },
  ],
}

const NOT_FOUND = {
  kind: "not-found",
  message: "no commit",
  details: "fatal: bad object",
}

/** Stands for src-tauri: one repository with one commit. */
function fakeRust(): void {
  mockIPC((command, args) => {
    if (commandArgument(args, "sha") !== SHA) {
      return tauriRejection(NOT_FOUND)
    }
    if (command === "commit_detail") {
      return DETAIL
    }
    if (command === "file_diff") {
      const file = commandArgument(args, "file")
      return commandArgument(file, "path") === "logo.png"
        ? { kind: "binary" }
        : TEXT_DIFF
    }
    return tauriRejection(`command ${command} not found`)
  })
}

function rustAnswers(answer: unknown): unknown[] {
  const calls: unknown[] = []
  mockIPC((command, args) => {
    calls.push({ command, args })
    return answer
  })
  return calls
}

afterEach(() => {
  clearMocks()
})

describeCommitInspectorContract(() => {
  fakeRust()
  return {
    inspector: new TauriCommitInspector(),
    repository: repositoryPath(),
    sha: sha(SHA),
    textFile: "src/logo.ts",
    binaryFile: "logo.png",
    unknown: sha("0".repeat(40)),
  }
})

describe("TauriCommitInspector", () => {
  it("sends the file and where it came from to file_diff", async () => {
    const calls = rustAnswers({ kind: "binary" })

    await new TauriCommitInspector().fileDiff(repositoryPath(), {
      sha: sha(SHA),
      path: "src/new name.ts",
      oldPath: "src/old.ts",
    })

    expect(calls).toEqual([
      {
        command: "file_diff",
        args: {
          path: CANOPEE,
          sha: SHA,
          file: { path: "src/new name.ts", oldPath: "src/old.ts" },
        },
      },
    ])
  })

  it("keeps the marker of a file without a final newline", async () => {
    rustAnswers(TEXT_DIFF)

    const diff = await new TauriCommitInspector().fileDiff(repositoryPath(), {
      sha: sha(SHA),
      path: "src/logo.ts",
      oldPath: null,
    })

    expect(diff).toEqual({
      kind: "text",
      truncated: false,
      hunks: [
        {
          header: "@@ -0,0 +1 @@",
          lines: [
            {
              kind: "addition",
              content: "export const logo = 1",
              oldNumber: null,
              newNumber: 1,
              noNewline: true,
            },
          ],
        },
      ],
    })
  })

  it("throws invalid-response for a malformed payload", async () => {
    rustAnswers({ ...DETAIL, files: [{ status: "exploded" }] })

    await expect(
      new TauriCommitInspector().detail(repositoryPath(), sha(SHA))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })
})
