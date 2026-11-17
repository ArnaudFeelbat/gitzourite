import { describe, expect, it } from "vitest"

import { repositoryFromDto, workspaceFromDto, workspaceToDto } from "./mapper"

describe("repositoryFromDto", () => {
  it("keeps what Rust described", () => {
    expect(
      repositoryFromDto({
        path: "/Users/vous/Projets/canopee",
        name: "canopee",
        head: { kind: "unborn", branch: "main" },
      })
    ).toEqual({
      path: "/Users/vous/Projets/canopee",
      name: "canopee",
      head: { kind: "unborn", branch: "main" },
    })
  })

  it("refuses a path that is not absolute", () => {
    expect(
      repositoryFromDto({
        path: "canopee",
        name: "canopee",
        head: { kind: "branch", name: "main" },
      })
    ).toBeNull()
  })
})

describe("workspaceFromDto", () => {
  it("round-trips through workspaceToDto", () => {
    const dto = {
      version: 1 as const,
      tabs: [{ path: "/a/canopee", name: "canopee" }],
      activePath: "/a/canopee",
      recents: [{ path: "/a/canopee", name: "canopee" }],
    }

    expect(workspaceToDto(workspaceFromDto(dto))).toEqual(dto)
  })

  it("drops entries whose path is not absolute, and repairs the active tab", () => {
    const workspace = workspaceFromDto({
      version: 1,
      tabs: [
        { path: "relative", name: "x" },
        { path: "/a/lanterne", name: "lanterne" },
      ],
      activePath: "relative",
      recents: [{ path: "relative", name: "x" }],
    })

    expect(workspace).toEqual({
      tabs: [{ path: "/a/lanterne", name: "lanterne" }],
      activePath: "/a/lanterne",
      recents: [],
    })
  })
})
