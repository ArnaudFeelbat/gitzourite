import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { TagName } from "../../domain/tag"
import type { TagCatalog } from "./tag-catalog"

export interface TagCatalogFixture {
  readonly catalog: TagCatalog
  readonly repository: RepositoryPath
  /** A tag of `repository`. */
  readonly tag: TagName
  /** A repository with no tag. */
  readonly untagged: RepositoryPath
}

/** What every TagCatalog must do, whatever reads git behind it. */
export function describeTagCatalogContract(
  createFixture: () => TagCatalogFixture
): void {
  describe("TagCatalog contract", () => {
    it("lists the tags, each with the commit it names", async () => {
      const { catalog, repository, tag } = createFixture()

      const tags = await catalog.list(repository)

      expect(tags.find(({ name }) => name === tag)).toEqual({
        name: tag,
        target: expect.stringMatching(/^[0-9a-f]{40}$/) as unknown,
      })
    })

    it("lists them in refname order", async () => {
      const { catalog, repository } = createFixture()

      const names = (await catalog.list(repository)).map(({ name }) => name)

      expect(names).toEqual([...names].sort())
    })

    it("lists nothing in a repository with no tag", async () => {
      const { catalog, untagged } = createFixture()

      expect(await catalog.list(untagged)).toEqual([])
    })
  })
}
