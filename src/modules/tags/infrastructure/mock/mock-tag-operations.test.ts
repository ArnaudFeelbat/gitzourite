import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"
import { tag } from "@/test/tags"

import { describeTagOperationsContract } from "../../application/ports/tag-operations.contract"
import { MockTagOperations } from "./mock-tag-operations"

const GITZOURITE = fictionalRepository("gitzourite")

describeTagOperationsContract(() => ({
  operations: new MockTagOperations(new MockGitWorld(), instantClock),
  repository: GITZOURITE,
  published: tag("v0.1.0"),
  localOnly: tag("essai-local"),
  missing: tag("v9.9.9"),
  offline: { repository: fictionalRepository("lanterne"), tag: tag("v0.1.0") },
  local: { repository: fictionalRepository("atelier"), tag: tag("v0.1.0") },
}))

describe("MockTagOperations", () => {
  function setUp() {
    const world = new MockGitWorld()
    return {
      world,
      operations: new MockTagOperations(world, instantClock),
      repository: world.repository(GITZOURITE),
    }
  }

  it("deletes only where asked", async () => {
    const { operations, repository } = setUp()

    await operations.delete(GITZOURITE, {
      name: tag("v0.1.0"),
      place: "origin",
    })

    expect(repository.remoteServerTag("origin", "v0.1.0")).toBeUndefined()
    expect(repository.tag("v0.1.0")).toBeDefined()
  })

  it("deletes nothing when origin lacks the tag", async () => {
    const { operations, repository } = setUp()

    await operations.delete(GITZOURITE, {
      name: tag("essai-local"),
      place: "everywhere",
    })

    expect(repository.tag("essai-local")).toBeDefined()
  })

  it("deletes both", async () => {
    const { operations, repository } = setUp()

    await operations.delete(GITZOURITE, {
      name: tag("v0.1.0"),
      place: "everywhere",
    })

    expect(repository.tag("v0.1.0")).toBeUndefined()
    expect(repository.remoteServerTag("origin", "v0.1.0")).toBeUndefined()
  })
})
