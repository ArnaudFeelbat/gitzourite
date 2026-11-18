import { describe, expect, it } from "vitest"

import { branch } from "@/test/branches"

import {
  defaultSquashMessage,
  mergeBlocker,
  mergeModeAvailability,
  mergeSourceLabel,
  type MergeSource,
} from "./merge"

const LOCAL: MergeSource = { kind: "local", name: branch("feat/x") }
const REMOTE: MergeSource = {
  kind: "remote",
  remote: "origin",
  name: branch("feat/x"),
}

describe("mergeSourceLabel", () => {
  it("names a remote branch with its remote, as git does", () => {
    expect(mergeSourceLabel(LOCAL)).toBe("feat/x")
    expect(mergeSourceLabel(REMOTE)).toBe("origin/feat/x")
  })
})

describe("mergeModeAvailability", () => {
  it("offers every mode when HEAD can just move forward", () => {
    expect(mergeModeAvailability({ commits: 2, fastForward: true })).toEqual({
      "merge-commit": null,
      squash: null,
      "fast-forward": null,
    })
  })

  it("refuses a fast-forward once the branches diverged", () => {
    expect(mergeModeAvailability({ commits: 2, fastForward: false })).toEqual({
      "merge-commit": null,
      squash: null,
      "fast-forward": "diverged",
    })
  })

  it("offers nothing when HEAD holds the source already", () => {
    expect(mergeModeAvailability({ commits: 0, fastForward: false })).toEqual({
      "merge-commit": "up-to-date",
      squash: "up-to-date",
      "fast-forward": "up-to-date",
    })
  })
})

describe("defaultSquashMessage", () => {
  it("names the source and the branch it goes into", () => {
    expect(defaultSquashMessage(LOCAL, branch("develop"))).toEqual({
      summary: "Squash branch 'feat/x' into develop",
      description: null,
    })
  })

  it("names only the source when HEAD is on no branch", () => {
    expect(defaultSquashMessage(REMOTE, null)).toEqual({
      summary: "Squash branch 'origin/feat/x'",
      description: null,
    })
  })
})

describe("mergeBlocker", () => {
  const IDLE = { kind: "idle", conflicts: [] } as const

  it("refuses to merge a branch into itself", () => {
    expect(
      mergeBlocker({ head: branch("feat/x"), source: LOCAL, operation: IDLE })
    ).toBe("same-branch")
  })

  it("lets a branch take its own remote branch", () => {
    expect(
      mergeBlocker({ head: branch("feat/x"), source: REMOTE, operation: IDLE })
    ).toBeNull()
  })

  it("waits for the operation in progress first", () => {
    expect(
      mergeBlocker({
        head: branch("feat/x"),
        source: LOCAL,
        operation: { kind: "in-progress", operation: "merge", conflicts: [] },
      })
    ).toBe("operation-in-progress")
  })

  it("merges into a detached HEAD", () => {
    expect(mergeBlocker({ head: null, source: LOCAL, operation: IDLE })).toBe(
      null
    )
  })
})
