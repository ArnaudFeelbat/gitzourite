import { describe, expect, it } from "vitest"

import {
  repositoryFromDto,
  workspaceFromDto,
  workspaceToDto,
  worktreeFromDto,
} from "./mapper"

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

describe("worktreeFromDto", () => {
  it("keeps a work tree on a branch, and a detached one", () => {
    expect(worktreeFromDto({ path: "/a/canopee", branch: "feat/x" })).toEqual({
      path: "/a/canopee",
      branch: "feat/x",
    })
    expect(worktreeFromDto({ path: "/a/canopee-2", branch: null })).toEqual({
      path: "/a/canopee-2",
      branch: null,
    })
  })

  it("refuses a relative path, or a branch name git would refuse", () => {
    expect(worktreeFromDto({ path: "canopee", branch: null })).toBeNull()
    expect(worktreeFromDto({ path: "/a/canopee", branch: "a..b" })).toBeNull()
  })
})
