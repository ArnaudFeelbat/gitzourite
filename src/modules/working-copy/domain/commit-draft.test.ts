import { describe, expect, it } from "vitest"

import {
  cleanAfterCommit,
  commitBlocker,
  EMPTY_DRAFT,
  withAmend,
} from "./commit-draft"
import type { WorkingCopyStatus } from "./working-copy-status"

const LAST = "Add the tabs\n\nThey can be reordered."

const STAGED: WorkingCopyStatus = {
  staged: [{ status: "added", path: "a.ts", oldPath: null }],
  unstaged: [],
  conflicted: [],
}
const NOTHING_STAGED: WorkingCopyStatus = {
  staged: [],
  unstaged: [{ status: "modified", path: "b.ts", oldPath: null }],
  conflicted: [],
}

describe("withAmend", () => {
  it("fills empty fields with the last commit's message", () => {
    expect(withAmend(EMPTY_DRAFT, true, LAST)).toEqual({
      summary: "Add the tabs",
      description: "They can be reordered.",
      amend: true,
      prefilled: LAST,
    })
  })

  it("never replaces what was written", () => {
    const written = { ...EMPTY_DRAFT, summary: "Mine" }

    expect(withAmend(written, true, LAST)).toEqual({
      ...written,
      amend: true,
      prefilled: null,
    })
  })

  it("empties the fields again when unticked untouched, keeps them once edited", () => {
    const filled = withAmend(EMPTY_DRAFT, true, LAST)

    expect(withAmend(filled, false, LAST)).toEqual(EMPTY_DRAFT)
    expect(
      withAmend({ ...filled, summary: "Add the tab strip" }, false, LAST)
    ).toEqual({
      summary: "Add the tab strip",
      description: "They can be reordered.",
      amend: false,
      prefilled: null,
    })
  })
})

describe("commitBlocker", () => {
  const written = { ...EMPTY_DRAFT, summary: "Fix" }

  it("lets a written message with staged changes through", () => {
    expect(commitBlocker(STAGED, written, true)).toBeNull()
  })

  it("asks for staged changes, unless amending", () => {
    expect(commitBlocker(NOTHING_STAGED, written, true)).toBe("nothing-staged")
    expect(
      commitBlocker(NOTHING_STAGED, { ...written, amend: true }, true)
    ).toBeNull()
  })

  it("asks for a summary, a commit to amend, and resolved conflicts first", () => {
    expect(commitBlocker(STAGED, EMPTY_DRAFT, true)).toBe("summary-missing")
    expect(commitBlocker(STAGED, { ...written, amend: true }, false)).toBe(
      "no-commit-to-amend"
    )
    expect(
      commitBlocker(
        { ...STAGED, conflicted: [{ path: "c", kind: "both-added" }] },
        written,
        true
      )
    ).toBe("unmerged-files")
  })
})

describe("cleanAfterCommit", () => {
  it("is clean when everything changed is staged", () => {
    expect(cleanAfterCommit(STAGED)).toBe(true)
    expect(cleanAfterCommit(NOTHING_STAGED)).toBe(false)
  })
})
