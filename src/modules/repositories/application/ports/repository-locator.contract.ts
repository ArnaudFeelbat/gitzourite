import { describe, expect, it } from "vitest"

import type { CloneUrl } from "../../domain/clone-url"
import { folderOfRepository, type FolderPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"

import type { RepositoryLocator } from "./repository-locator"

export interface RepositoryLocatorFixture {
  readonly locator: RepositoryLocator
  /** A repository the locator finds, as it describes it. */
  readonly repository: Repository
  /** A folder inside that repository. */
  readonly subfolder: FolderPath
  /** A folder in no repository. */
  readonly outside: FolderPath
  /** A folder that does not exist. */
  readonly missing: FolderPath
  /** A URL the locator can clone. */
  readonly cloneable: CloneUrl
  /** A destination that does not exist yet. */
  readonly freeDestination: FolderPath
  /** A destination that already holds files. */
  readonly occupiedDestination: FolderPath
}

/** What every RepositoryLocator must do, whatever runs git behind it. */
export function describeRepositoryLocatorContract(
  createFixture: () => RepositoryLocatorFixture
): void {
  describe("RepositoryLocator contract", () => {
    it("finds a repository at its root", async () => {
      const { locator, repository } = createFixture()

      expect(
        await locator.inspect(folderOfRepository(repository.path))
      ).toEqual({
        ok: true,
        value: repository,
      })
    })

    it("opens the repository around a subfolder", async () => {
      const { locator, repository, subfolder } = createFixture()

      expect(await locator.inspect(subfolder)).toEqual({
        ok: true,
        value: repository,
      })
    })

    it("says a folder outside any repository is not one", async () => {
      const { locator, outside } = createFixture()

      expect(await locator.inspect(outside)).toEqual({
        ok: false,
        error: { kind: "not-a-repository" },
      })
    })

    it("says a folder that is gone is not a repository", async () => {
      const { locator, missing } = createFixture()

      expect(await locator.inspect(missing)).toEqual({
        ok: false,
        error: { kind: "not-a-repository" },
      })
    })

    it("clones into a free destination, then finds the clone there", async () => {
      const { locator, cloneable, freeDestination } = createFixture()

      const cloned = await locator.clone({
        url: cloneable,
        destination: freeDestination,
      })

      expect(cloned.ok && cloned.value.path).toBe(freeDestination)
      expect(cloned.ok && cloned.value.name).toBe(
        freeDestination.split("/").at(-1)
      )
      expect(await locator.inspect(freeDestination)).toEqual(cloned)
    })

    it("refuses a destination that already holds files", async () => {
      const { locator, cloneable, occupiedDestination } = createFixture()

      const cloned = await locator.clone({
        url: cloneable,
        destination: occupiedDestination,
      })

      expect(cloned).toMatchObject({
        ok: false,
        error: { kind: "destination-exists" },
      })
    })
  })
}
