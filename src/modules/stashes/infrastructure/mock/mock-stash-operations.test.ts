import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { MOCK_STASH_CONFLICT_FILE } from "@/shared/infrastructure/mock/mock-seed"
import { fictionalRepository } from "@/test/branches"
import { GONE_STASH, seededStashes, stashSha } from "@/test/stashes"

import { describeStashOperationsContract } from "../../application/ports/stash-operations.contract"
import { MockStashOperations } from "./mock-stash-operations"

const GITZOURITE = fictionalRepository("gitzourite")
const CANOPEE = fictionalRepository("canopee")
const STASHED_AT = new Date("2026-03-04T10:00:00Z")

describeStashOperationsContract(() => ({
  operations: new MockStashOperations(new MockGitWorld(), instantClock),
  dirty: CANOPEE,
  clean: GITZOURITE,
  stopped: fictionalRepository("lanterne"),
  empty: fictionalRepository("brouillon"),
  applies: {
    repository: GITZOURITE,
    stash: stashSha(seededStashes("gitzourite").feature.sha),
  },
  conflicts: {
    repository: GITZOURITE,
    stash: stashSha(seededStashes("gitzourite").main.sha),
    file: MOCK_STASH_CONFLICT_FILE,
  },
  overwrites: {
    repository: CANOPEE,
    stash: stashSha(seededStashes("canopee").feature.sha),
  },
  gone: GONE_STASH,
}))

describe("MockStashOperations", () => {
  function setUp(path = GITZOURITE) {
    const world = new MockGitWorld()
    return {
      operations: new MockStashOperations(
        world,
        instantClock,
        () => STASHED_AT
      ),
      repository: world.repository(path),
    }
  }

  it("puts every change aside, untracked files included, as the newest stash", async () => {
    const { operations, repository } = setUp(CANOPEE)
    const head = repository.headSha
    const before = repository.stashes.length

    await operations.push(CANOPEE)

    const [newest] = repository.stashes
    expect(repository.stashes).toHaveLength(before + 1)
    expect(newest).toMatchObject({ base: head, date: STASHED_AT })
    expect(newest?.message).toMatch(/^WIP on [^:]+: [0-9a-f]{7} /)
    expect(newest?.changes.map(({ path }) => path)).toContain(
      "notes/idées à trier.md"
    )
    expect(repository.workTree.staged).toEqual([])
    expect(repository.workTree.unstaged).toEqual([])
  })

  it("brings the work back and drops the stash on a pop", async () => {
    const { operations, repository } = setUp()
    const { feature } = seededStashes("gitzourite")

    await operations.pop(GITZOURITE, stashSha(feature.sha))

    expect(repository.stash(feature.sha)).toBeUndefined()
    expect(repository.workTree.unstaged.map(({ path }) => path)).toEqual([
      "notes/à reprendre.md",
      "src/app/app-layout.tsx",
    ])
  })

  it("keeps a stash an apply brought back", async () => {
    const { operations, repository } = setUp()
    const { feature } = seededStashes("gitzourite")

    await operations.apply(GITZOURITE, stashSha(feature.sha))

    expect(repository.stash(feature.sha)).toBeDefined()
  })

  it("keeps a stash whose pop conflicted, its file left unmerged", async () => {
    const { operations, repository } = setUp()
    const { main } = seededStashes("gitzourite")

    await operations.pop(GITZOURITE, stashSha(main.sha))

    expect(repository.stash(main.sha)).toBeDefined()
    expect(repository.operation).toBeNull()
    expect(repository.workTree.conflicted).toEqual([
      { path: MOCK_STASH_CONFLICT_FILE, kind: "both-modified" },
    ])
  })

  it("changes nothing when it refuses to overwrite, naming the files", async () => {
    const { operations, repository } = setUp(CANOPEE)
    const { feature } = seededStashes("canopee")
    const unstaged = repository.workTree.unstaged

    const outcome = await operations.pop(CANOPEE, stashSha(feature.sha))

    expect(outcome).toMatchObject({
      ok: false,
      error: {
        details: expect.stringContaining("src/app/app-layout.tsx") as unknown,
      },
    })
    expect(repository.stash(feature.sha)).toBeDefined()
    expect(repository.workTree.unstaged).toEqual(unstaged)
  })

  it("refuses with unmerged files, after a stash conflicted", async () => {
    const { operations } = setUp()
    const { main, feature } = seededStashes("gitzourite")
    await operations.apply(GITZOURITE, stashSha(main.sha))

    expect(
      await operations.apply(GITZOURITE, stashSha(feature.sha))
    ).toMatchObject({ ok: false, error: { kind: "unmerged-files" } })
    expect(await operations.push(GITZOURITE)).toMatchObject({
      ok: false,
      error: { kind: "unmerged-files" },
    })
  })

  it("cannot stash before the first commit", async () => {
    const { operations } = setUp()

    await expect(
      operations.push(fictionalRepository("brouillon"))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "failed" })
  })
})
