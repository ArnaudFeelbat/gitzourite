import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { TagName } from "../../domain/tag"
import type { TagOperations } from "./tag-operations"

export interface TagOperationsFixture {
  readonly operations: TagOperations
  readonly repository: RepositoryPath
  /** A tag of `repository` that `origin` holds too. */
  readonly published: TagName
  /** A tag of `repository` that `origin` lacks. */
  readonly localOnly: TagName
  /** A name no tag of `repository` has. */
  readonly missing: TagName
  /** A repository whose remote cannot be reached, and one of its tags. */
  readonly offline: {
    readonly repository: RepositoryPath
    readonly tag: TagName
  }
  /** A repository with no remote, and one of its tags. */
  readonly local: {
    readonly repository: RepositoryPath
    readonly tag: TagName
  }
}

/** What every TagOperations must do, whatever runs git behind it. */
export function describeTagOperationsContract(
  createFixture: () => TagOperationsFixture
): void {
  describe("TagOperations contract", () => {
    for (const place of ["local", "origin", "everywhere"] as const) {
      it(`deletes a published tag (${place})`, async () => {
        const { operations, repository, published } = createFixture()
        const request = { name: published, place }

        expect(await operations.delete(repository, request)).toEqual({
          ok: true,
          value: request,
        })
      })
    }

    it("deletes a tag origin lacks locally", async () => {
      const { operations, repository, localOnly } = createFixture()

      expect(
        await operations.delete(repository, { name: localOnly, place: "local" })
      ).toMatchObject({ ok: true })
    })

    it("says origin does not hold the tag", async () => {
      const { operations, repository, localOnly } = createFixture()

      for (const place of ["origin", "everywhere"] as const) {
        expect(
          await operations.delete(repository, { name: localOnly, place })
        ).toEqual({ ok: false, error: { kind: "not-on-origin" } })
      }
    })

    it("says there is no such local tag", async () => {
      const { operations, repository, missing } = createFixture()

      expect(
        await operations.delete(repository, { name: missing, place: "local" })
      ).toEqual({ ok: false, error: { kind: "not-found" } })
    })

    it("says there is no origin to delete on", async () => {
      const { operations, local } = createFixture()

      expect(
        await operations.delete(local.repository, {
          name: local.tag,
          place: "everywhere",
        })
      ).toEqual({ ok: false, error: { kind: "no-remote" } })
    })

    it("says when origin cannot be reached, with git's words", async () => {
      const { operations, offline } = createFixture()

      expect(
        await operations.delete(offline.repository, {
          name: offline.tag,
          place: "origin",
        })
      ).toMatchObject({
        ok: false,
        error: { kind: "network", details: expect.any(String) as unknown },
      })
    })
  })
}
