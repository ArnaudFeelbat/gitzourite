import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import { headBranch } from "../../domain/branch"
import type { BranchName } from "../../domain/branch-name"
import type { BranchCatalog } from "./branch-catalog"

export interface BranchCatalogFixture {
  readonly catalog: BranchCatalog
  readonly repository: RepositoryPath
  /** The branch checked out in `repository`. */
  readonly headBranch: BranchName
  /** A branch behind or ahead of its upstream, and by how much. */
  readonly tracking: {
    readonly name: BranchName
    readonly ahead: number
    readonly behind: number
  }
  /** A branch whose upstream was deleted on the remote and pruned. */
  readonly gone: BranchName
  /** A remote branch of `repository`. */
  readonly remote: { readonly remote: string; readonly name: BranchName }
  /** A repository with no commit yet. */
  readonly empty: RepositoryPath
}

/** What every BranchCatalog must do, whatever reads git behind it. */
export function describeBranchCatalogContract(
  createFixture: () => BranchCatalogFixture
): void {
  describe("BranchCatalog contract", () => {
    it("marks the branch HEAD points at, and only it", async () => {
      const fixture = createFixture()

      const list = await fixture.catalog.list(fixture.repository)

      expect(headBranch(list)?.name).toBe(fixture.headBranch)
      expect(list.local.filter(({ isHead }) => isHead)).toHaveLength(1)
    })

    it("says how far a branch is from its upstream", async () => {
      const { catalog, repository, tracking } = createFixture()

      const list = await catalog.list(repository)

      expect(list.local.find(({ name }) => name === tracking.name)).toEqual(
        expect.objectContaining({
          upstream: expect.objectContaining({
            state: {
              kind: "tracking",
              ahead: tracking.ahead,
              behind: tracking.behind,
            },
          }) as unknown,
        })
      )
    })

    it("says when an upstream is gone", async () => {
      const { catalog, repository, gone } = createFixture()

      const list = await catalog.list(repository)

      expect(
        list.local.find(({ name }) => name === gone)?.upstream?.state
      ).toEqual({ kind: "gone" })
    })

    it("lists the remote branches with their remote", async () => {
      const { catalog, repository, remote } = createFixture()

      const list = await catalog.list(repository)

      expect(list.remote).toContainEqual(expect.objectContaining(remote))
    })

    it("lists nothing in a repository with no commit", async () => {
      const { catalog, empty } = createFixture()

      expect(await catalog.list(empty)).toEqual({ local: [], remote: [] })
    })
  })
}
