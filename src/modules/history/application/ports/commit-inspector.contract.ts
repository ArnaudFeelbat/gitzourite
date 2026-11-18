import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { CommitSha } from "../../domain/commit"
import type { CommitInspector } from "./commit-inspector"

export interface CommitInspectorFixture {
  readonly inspector: CommitInspector
  readonly repository: RepositoryPath
  /** A commit that changed a text file and a binary one. */
  readonly sha: CommitSha
  readonly textFile: string
  readonly binaryFile: string
  /** A well-formed id no commit has. */
  readonly unknown: CommitSha
}

/** What every CommitInspector must do. */
export function describeCommitInspectorContract(
  createFixture: () => CommitInspectorFixture
): void {
  describe("CommitInspector contract", () => {
    it("reads a commit's message and changed files", async () => {
      const { inspector, repository, sha, textFile, binaryFile } =
        createFixture()

      const detail = await inspector.detail(repository, sha)

      expect(detail.sha).toBe(sha)
      expect(detail.message).not.toBe("")
      expect(detail.files.map(({ path }) => path)).toEqual(
        expect.arrayContaining([textFile, binaryFile])
      )
    })

    it("rejects an unknown commit as not-found", async () => {
      const { inspector, repository, unknown } = createFixture()

      await expect(inspector.detail(repository, unknown)).rejects.toMatchObject(
        { name: "GatewayError", kind: "not-found" }
      )
    })

    it("diffs a text file into hunks of numbered lines", async () => {
      const { inspector, repository, sha, textFile } = createFixture()

      const diff = await inspector.fileDiff(repository, {
        sha,
        path: textFile,
        oldPath: null,
      })

      expect(diff.kind).toBe("text")
      const firstLine = diff.kind === "text" ? diff.hunks[0]?.lines[0] : null
      expect(
        firstLine?.oldNumber !== null || firstLine.newNumber !== null
      ).toBe(true)
    })

    it("says a binary file is binary", async () => {
      const { inspector, repository, sha, binaryFile } = createFixture()

      expect(
        await inspector.fileDiff(repository, {
          sha,
          path: binaryFile,
          oldPath: null,
        })
      ).toEqual({ kind: "binary" })
    })
  })
}
