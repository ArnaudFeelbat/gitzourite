import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { OngoingOperation } from "../../domain/operation"
import type { ConflictResolver } from "./conflict-resolver"

export interface ConflictResolverFixture {
  readonly resolver: ConflictResolver
  /** With an operation stopped on conflicts. */
  readonly busy: RepositoryPath
  /** That operation, and its unmerged files. */
  readonly operation: OngoingOperation
  readonly conflicts: readonly string[]
  /** With nothing in progress and nothing unmerged. */
  readonly idle: RepositoryPath
}

/** What every ConflictResolver must do, whatever runs git behind it. */
export function describeConflictResolverContract(
  createFixture: () => ConflictResolverFixture
): void {
  describe("ConflictResolver contract", () => {
    async function resolveAll({
      resolver,
      busy,
      conflicts,
    }: ConflictResolverFixture): Promise<void> {
      for (const path of conflicts) {
        expect(await resolver.markResolved(busy, path)).toEqual({
          ok: true,
          value: null,
        })
      }
    }

    it("reads the operation in progress and its unmerged files", async () => {
      const { resolver, busy, operation, conflicts } = createFixture()

      const status = await resolver.status(busy)

      expect(status).toMatchObject({ kind: "in-progress", operation })
      expect(status.conflicts.map(({ path }) => path)).toEqual(conflicts)
    })

    it("reads an idle repository", async () => {
      const { resolver, idle } = createFixture()

      expect(await resolver.status(idle)).toEqual({
        kind: "idle",
        conflicts: [],
      })
    })

    it("marks a file resolved", async () => {
      const fixture = createFixture()
      const [first] = fixture.conflicts
      if (first === undefined) throw new Error("fixture")

      expect(await fixture.resolver.markResolved(fixture.busy, first)).toEqual({
        ok: true,
        value: null,
      })
      const status = await fixture.resolver.status(fixture.busy)
      expect(status.conflicts.map(({ path }) => path)).not.toContain(first)
    })

    it("says a file is not unmerged", async () => {
      const { resolver, busy } = createFixture()

      expect(
        await resolver.markResolved(busy, "nothing/unmerged.txt")
      ).toMatchObject({ ok: false, error: { kind: "not-found" } })
    })

    it("has nothing to resolve while idle", async () => {
      const { resolver, idle } = createFixture()

      expect(
        await resolver.markResolved(idle, "nothing/unmerged.txt")
      ).toMatchObject({ ok: false, error: { kind: "no-operation" } })
    })

    it("continues only once every file is resolved", async () => {
      const fixture = createFixture()
      const { resolver, busy } = fixture

      expect(await resolver.continue(busy)).toMatchObject({
        ok: false,
        error: { kind: "unmerged-files" },
      })
      await resolveAll(fixture)
      expect(await resolver.continue(busy)).toEqual({
        ok: true,
        value: { kind: "done", head: expect.any(String) as unknown },
      })
      expect(await resolver.status(busy)).toEqual({
        kind: "idle",
        conflicts: [],
      })
    })

    it("aborts, leaving nothing in progress", async () => {
      const { resolver, busy } = createFixture()

      expect(await resolver.abort(busy)).toEqual({ ok: true, value: null })
      expect(await resolver.status(busy)).toEqual({
        kind: "idle",
        conflicts: [],
      })
    })

    it("has nothing to continue or abort while idle", async () => {
      const { resolver, idle } = createFixture()

      expect(await resolver.continue(idle)).toMatchObject({
        ok: false,
        error: { kind: "no-operation" },
      })
      expect(await resolver.abort(idle)).toMatchObject({
        ok: false,
        error: { kind: "no-operation" },
      })
    })
  })
}
