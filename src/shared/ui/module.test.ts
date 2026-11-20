import { describe, expect, it } from "vitest"

import { matchedScreen, type ScreenHandle } from "./module"

const COMMIT_SCREEN: ScreenHandle = { useDetailPanel: () => null }
const FILE_SCREEN: ScreenHandle = { useDetailPanel: () => null }

describe("matchedScreen", () => {
  it("takes the deepest route that declares a detail panel", () => {
    expect(
      matchedScreen([
        { id: "root", handle: undefined },
        { id: "history", handle: COMMIT_SCREEN },
        { id: "file", handle: FILE_SCREEN },
      ])
    ).toEqual({ id: "file", handle: FILE_SCREEN })
  })

  it("skips routes that declare none, or something else", () => {
    expect(
      matchedScreen([
        { id: "history", handle: COMMIT_SCREEN },
        { id: "titled", handle: { title: "x" } },
        { id: "empty", handle: null },
      ])
    ).toEqual({ id: "history", handle: COMMIT_SCREEN })
  })

  it("finds none when no route declares a detail panel", () => {
    expect(
      matchedScreen([
        { id: "root", handle: undefined },
        { id: "odd", handle: { useDetailPanel: "nope" } },
      ])
    ).toBeNull()
  })
})
