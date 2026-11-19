import { describe, expect, it } from "vitest"

import { rewordBlocker, rewriteBlocker } from "./rewriting"

const ORIGINAL = { summary: "Read the refs", description: "Once per tab." }

describe("rewordBlocker", () => {
  it("asks for a summary", () => {
    expect(rewordBlocker(null, ORIGINAL)).toBe("summary-missing")
  })

  it("refuses the message the commit has already", () => {
    expect(rewordBlocker({ ...ORIGINAL }, ORIGINAL)).toBe("unchanged")
  })

  it("accepts a new summary or a new description", () => {
    expect(rewordBlocker({ ...ORIGINAL, summary: "Read refs" }, ORIGINAL)).toBe(
      null
    )
    expect(rewordBlocker({ ...ORIGINAL, description: "" }, ORIGINAL)).toBe(null)
  })
})

describe("rewriteBlocker", () => {
  const ready = {
    head: "branch",
    operationInProgress: false,
    parents: 1,
  } as const

  it("offers every rewrite of a commit with one parent on a branch", () => {
    expect(rewriteBlocker("reword", ready)).toBe(null)
    expect(rewriteBlocker("drop", ready)).toBe(null)
    expect(rewriteBlocker("move-down", ready)).toBe(null)
  })

  it("needs a branch checked out, with a commit", () => {
    expect(rewriteBlocker("drop", { ...ready, head: "unborn" })).toBe("unborn")
    expect(rewriteBlocker("move-down", { ...ready, head: "detached" })).toBe(
      "detached-head"
    )
  })

  it("waits for the operation in progress", () => {
    expect(
      rewriteBlocker("reword", { ...ready, operationInProgress: true })
    ).toBe("operation-in-progress")
  })

  it("refuses a merge commit", () => {
    expect(rewriteBlocker("drop", { ...ready, parents: 2 })).toBe(
      "merge-commit"
    )
  })

  it("rewords the root commit, but neither drops nor moves it", () => {
    const root = { ...ready, parents: 0 }

    expect(rewriteBlocker("reword", root)).toBe(null)
    expect(rewriteBlocker("drop", root)).toBe("root-commit")
    expect(rewriteBlocker("move-down", root)).toBe("root-commit")
  })
})
