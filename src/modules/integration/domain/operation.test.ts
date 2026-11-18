import { describe, expect, it } from "vitest"

import { canAbort, continueBlocker, type OperationStatus } from "./operation"

const CONFLICT = { path: "package.json", kind: "both-modified" } as const

describe("continueBlocker", () => {
  it("has nothing to continue while idle, even with unmerged files", () => {
    expect(continueBlocker({ kind: "idle", conflicts: [CONFLICT] })).toBe(
      "no-operation"
    )
  })

  it("waits for every unmerged file to be resolved", () => {
    expect(
      continueBlocker({
        kind: "in-progress",
        operation: "cherry-pick",
        conflicts: [CONFLICT],
      })
    ).toBe("unmerged-files")
  })

  it("lets a resolved operation continue", () => {
    expect(
      continueBlocker({
        kind: "in-progress",
        operation: "merge",
        conflicts: [],
      })
    ).toBeNull()
  })
})

describe("canAbort", () => {
  it.each<[OperationStatus, boolean]>([
    [{ kind: "idle", conflicts: [CONFLICT] }, false],
    [{ kind: "in-progress", operation: "rebase", conflicts: [CONFLICT] }, true],
    [{ kind: "in-progress", operation: "squash-merge", conflicts: [] }, true],
  ])("for %o is %s", (status, expected) => {
    expect(canAbort(status)).toBe(expected)
  })
})
