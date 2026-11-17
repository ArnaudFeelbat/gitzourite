import { describe, expect, it } from "vitest"

import { parseRepositoryPath } from "./path"
import { knownRepositoryOf, shortSha } from "./repository"

describe("shortSha", () => {
  it("abbreviates a commit as git does", () => {
    expect(shortSha("4b825dc642cb6eb9a060e54bf8d69288fbee4904")).toBe("4b825dc")
  })
})

describe("knownRepositoryOf", () => {
  it("keeps where the repository is and its name, not its HEAD", () => {
    const path = parseRepositoryPath("/Users/vous/Projets/canopee")
    if (path === null) throw new Error("fixture")

    expect(
      knownRepositoryOf({
        path,
        name: "canopee",
        head: { kind: "branch", name: "main" },
      })
    ).toEqual({ path, name: "canopee" })
  })
})
