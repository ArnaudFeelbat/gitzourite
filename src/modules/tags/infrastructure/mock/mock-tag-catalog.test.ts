import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"
import { tag } from "@/test/tags"

import { describeTagCatalogContract } from "../../application/ports/tag-catalog.contract"
import { MockTagCatalog } from "./mock-tag-catalog"

const GITZOURITE = fictionalRepository("gitzourite")

describeTagCatalogContract(() => ({
  catalog: new MockTagCatalog(new MockGitWorld(), instantClock),
  repository: GITZOURITE,
  tag: tag("v0.1.0"),
  untagged: fictionalRepository("brouillon"),
}))

describe("MockTagCatalog", () => {
  it("reads what the shared world holds now", async () => {
    const world = new MockGitWorld()
    const catalog = new MockTagCatalog(world, instantClock)
    world.repository(GITZOURITE).deleteTag("v0.1.0")

    const names = (await catalog.list(GITZOURITE)).map(({ name }) => name)

    expect(names).not.toContain("v0.1.0")
    expect(names).toContain("essai-local")
  })

  it("takes the time it is given", async () => {
    const waits: number[] = []
    const catalog = new MockTagCatalog(
      new MockGitWorld(),
      {
        sleep: (milliseconds) => {
          waits.push(milliseconds)
          return Promise.resolve()
        },
      },
      15
    )

    await catalog.list(GITZOURITE)

    expect(waits).toEqual([15])
  })
})
