import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"

import { describeRepositoryOriginContract } from "../../application/ports/repository-origin.contract"
import { parseGitHubRepository } from "../../domain/github-repository"
import { MockRepositoryOrigin } from "./mock-repository-origin"

const VOUS_GITZOURITE = parseGitHubRepository("vous", "gitzourite")
if (VOUS_GITZOURITE === null) throw new Error("fixture")

function origin(): MockRepositoryOrigin {
  return new MockRepositoryOrigin(new MockGitWorld(), instantClock)
}

describeRepositoryOriginContract(() => ({
  origin: origin(),
  onGitHub: {
    repository: fictionalRepository("gitzourite"),
    gitHub: VOUS_GITZOURITE,
  },
  withoutOrigin: fictionalRepository("brouillon"),
}))

describe("MockRepositoryOrigin", () => {
  it("finds no origin in a repository made locally", async () => {
    expect(await origin().originOf(fictionalRepository("atelier"))).toEqual({
      kind: "no-origin",
    })
  })
})
