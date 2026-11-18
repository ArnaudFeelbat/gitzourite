import { describe, expect, it } from "vitest"

import { DEFAULT_PULL_MODE, PULL_MODES, pullModesFor } from "./pull"

describe("pullModesFor", () => {
  it("offers every mode for the branch checked out", () => {
    expect(pullModesFor(true)).toEqual(PULL_MODES)
  })

  it("only fast-forwards a branch not checked out", () => {
    expect(pullModesFor(false)).toEqual(["fast-forward"])
  })

  it("merges by default, as git pull does", () => {
    expect(PULL_MODES).toContain(DEFAULT_PULL_MODE)
    expect(DEFAULT_PULL_MODE).toBe("merge")
  })
})
