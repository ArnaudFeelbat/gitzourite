import { describe, expect, it } from "vitest"

import { openStashFileFromSearch, withOpenStashFile } from "./stash-search"

describe("the open stash file in the address", () => {
  it("keeps the history's own parameters beside it", () => {
    const search = withOpenStashFile(new URLSearchParams("repo=/r&commit=a"), {
      path: "src/new.ts",
      oldPath: "src/old.ts",
    })

    expect(search.get("repo")).toBe("/r")
    expect(search.get("commit")).toBe("a")
    expect(openStashFileFromSearch(search)).toEqual({
      path: "src/new.ts",
      oldPath: "src/old.ts",
    })
  })

  it("closes the file, and only it", () => {
    const open = withOpenStashFile(new URLSearchParams("commit=a"), {
      path: "notes.md",
      oldPath: null,
    })

    const closed = withOpenStashFile(open, null)

    expect(openStashFileFromSearch(closed)).toBeNull()
    expect(closed.toString()).toBe("commit=a")
  })
})
