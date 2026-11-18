import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import {
  MOCK_MAX_DIFF_LINES,
  MOCK_UNREADABLE_FILE,
} from "@/shared/infrastructure/mock/mock-seed"
import { seededHistory } from "@/test/history"

import type { RepositoryPath } from "@/modules/repositories"
import { parseRepositoryPath } from "@/modules/repositories/domain/path"

import { describeCommitInspectorContract } from "../../application/ports/commit-inspector.contract"
import { parseCommitSha } from "../../domain/commit"
import { MockCommitInspector } from "./mock-commit-inspector"

function repositoryPath(name: string): RepositoryPath {
  const path = parseRepositoryPath(`/Users/vous/Projets/${name}`)
  if (path === null) throw new Error("fixture")
  return path
}

const GITZOURITE = repositoryPath("gitzourite")

function commitTitled(subject: string) {
  const commit = seededHistory(GITZOURITE).commits.find(
    (each) => each.subject === subject
  )
  if (commit === undefined) throw new Error(`no commit "${subject}"`)
  return commit
}

describeCommitInspectorContract(() => {
  const unknown = parseCommitSha("0".repeat(40))
  if (unknown === null) throw new Error("fixture")
  return {
    inspector: new MockCommitInspector(new MockGitWorld(), instantClock),
    repository: GITZOURITE,
    sha: commitTitled("Add the application logo").sha,
    textFile: "index.html",
    binaryFile: "public/logo.png",
    unknown,
  }
})

describe("MockCommitInspector", () => {
  const inspector = new MockCommitInspector(new MockGitWorld(), instantClock)

  it("shows a rename with its old path", async () => {
    const detail = await inspector.detail(
      GITZOURITE,
      commitTitled("Rename the date helpers").sha
    )

    expect(detail.files).toContainEqual(
      expect.objectContaining({
        status: "renamed",
        path: "src/shared/format-date.ts",
        oldPath: "src/lib/date.ts",
      })
    )
  })

  it("cuts a huge diff short, and says so", async () => {
    const diff = await inspector.fileDiff(GITZOURITE, {
      sha: commitTitled("Vendor the generated GitHub schema").sha,
      path: "src/generated/github-schema.ts",
      oldPath: null,
    })

    expect(diff).toMatchObject({ kind: "text", truncated: true })
    expect(
      diff.kind === "text" && diff.hunks.flatMap((hunk) => hunk.lines).length
    ).toBe(MOCK_MAX_DIFF_LINES)
  })

  it("counts the lines of each file as its diff shows them", async () => {
    const { sha } = commitTitled("Remove the legacy theme")
    const detail = await inspector.detail(GITZOURITE, sha)
    const css = detail.files.find(({ path }) => path === "src/index.css")
    if (css === undefined) throw new Error("fixture")

    const diff = await inspector.fileDiff(GITZOURITE, {
      sha,
      path: css.path,
      oldPath: null,
    })

    const lines = diff.kind === "text" ? diff.hunks.flatMap((h) => h.lines) : []
    expect(lines.filter(({ kind }) => kind === "addition")).toHaveLength(
      css.additions ?? -1
    )
  })

  it("fails to read the unreadable file, with git's words", async () => {
    await expect(
      inspector.fileDiff(GITZOURITE, {
        sha: commitTitled("Document the unreadable case").sha,
        path: MOCK_UNREADABLE_FILE,
        oldPath: null,
      })
    ).rejects.toMatchObject({ kind: "failed" })
  })
})
