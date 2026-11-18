import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"

import { describeBranchCatalogContract } from "../../application/ports/branch-catalog.contract"
import { MockBranchCatalog } from "./mock-branch-catalog"

const GITZOURITE = fictionalRepository("gitzourite")

describeBranchCatalogContract(() => ({
  catalog: new MockBranchCatalog(new MockGitWorld(), instantClock),
  repository: GITZOURITE,
  headBranch: branch("develop"),
  tracking: { name: branch("feat/cherry-pick"), ahead: 0, behind: 2 },
  gone: branch("fix/onglets"),
  remote: { remote: "origin", name: branch("feat/export-pdf") },
  empty: fictionalRepository("brouillon"),
}))

describe("MockBranchCatalog", () => {
  it("reads what the shared world holds now", async () => {
    const world = new MockGitWorld()
    const catalog = new MockBranchCatalog(world, instantClock)
    const repository = world.repository(GITZOURITE)
    repository.setHead({ kind: "branch", name: "main" })

    const list = await catalog.list(GITZOURITE)

    expect(list.local.find(({ isHead }) => isHead)?.name).toBe("main")
  })

  it("has no remote branch in atelier, which has no remote", async () => {
    const catalog = new MockBranchCatalog(new MockGitWorld(), instantClock)

    const list = await catalog.list(fictionalRepository("atelier"))

    expect(list.remote).toEqual([])
    expect(list.local.every(({ upstream }) => upstream === null)).toBe(true)
  })

  it("takes the time it is given", async () => {
    const waits: number[] = []
    const catalog = new MockBranchCatalog(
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
