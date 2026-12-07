import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"
import { GONE_STASH, seededStashes, stashSha } from "@/test/stashes"

import { describeStashCatalogContract } from "../../application/ports/stash-catalog.contract"
import { MockStashCatalog } from "./mock-stash-catalog"

const GITZOURITE = fictionalRepository("gitzourite")
const { feature } = seededStashes("gitzourite")

describeStashCatalogContract(() => ({
  catalog: new MockStashCatalog(new MockGitWorld(), instantClock),
  repository: GITZOURITE,
  stash: {
    sha: stashSha(feature.sha),
    base: stashSha(feature.base),
    message: feature.message,
    modified: "src/app/app-layout.tsx",
    untracked: "notes/à reprendre.md",
  },
  empty: fictionalRepository("brouillon"),
  gone: GONE_STASH,
}))

describe("MockStashCatalog", () => {
  it("follows the world: a stash dropped there is gone from the list", async () => {
    const world = new MockGitWorld()
    const catalog = new MockStashCatalog(world, instantClock)

    world.repository(GITZOURITE).dropStash(feature.sha)

    const stashes = await catalog.list(GITZOURITE)
    expect(stashes.map(({ sha }) => sha)).not.toContain(feature.sha)
    expect(stashes.map(({ index }) => index)).toEqual([0])
  })

  it("says a file the stash does not hold is not found", async () => {
    const catalog = new MockStashCatalog(new MockGitWorld(), instantClock)

    await expect(
      catalog.fileDiff(GITZOURITE, {
        sha: stashSha(feature.sha),
        path: "README.md",
        oldPath: null,
      })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })
})
