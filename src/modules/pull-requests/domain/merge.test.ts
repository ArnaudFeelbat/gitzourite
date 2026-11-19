import { describe, expect, it } from "vitest"

import { parseCommitSha } from "@/modules/history"
import { branch } from "@/test/branches"

import {
  canDeleteSourceBranch,
  chosenMergeMethod,
  defaultMergeMessage,
  editedMergeMessage,
  mergeRequestOf,
  preferredMergeMethod,
  type MergeChoice,
} from "./merge"
import { parsePullRequestNumber, type PullRequestDetail } from "./pull-request"

function fixture<Value>(value: Value | null): Value {
  if (value === null) throw new Error("fixture")
  return value
}

const HEAD = fixture(parseCommitSha("a".repeat(40)))
const NUMBER = fixture(parsePullRequestNumber(42))

function pullRequest(fromFork = false): PullRequestDetail {
  return {
    number: NUMBER,
    title: "Add the sidebar",
    author: null,
    source: { branch: branch("feat/sidebar"), fromFork },
    target: branch("main"),
    draft: false,
    updatedAt: new Date("2026-03-02T10:00:00Z"),
    htmlUrl: "https://github.com/octo/hello/pull/42",
    body: null,
    state: "open",
    headSha: HEAD,
    mergeability: "clean",
  }
}

const CHOICE: MergeChoice = {
  method: "squash",
  message: { title: "  Add the sidebar (#42) ", body: "\nAll of it.\n" },
  deleteSourceBranch: true,
}

describe("preferredMergeMethod", () => {
  it("starts on a merge commit when allowed", () => {
    expect(preferredMergeMethod({ merge: true, squash: true })).toBe("merge")
  })

  it("starts on the one method allowed", () => {
    expect(preferredMergeMethod({ merge: false, squash: true })).toBe("squash")
  })

  it("has none to offer on a repository that allows neither", () => {
    expect(preferredMergeMethod({ merge: false, squash: false })).toBeNull()
  })
})

describe("defaultMergeMessage", () => {
  it("names the pull request and its branch on a merge commit, its title below", () => {
    expect(defaultMergeMessage(pullRequest(), "merge")).toEqual({
      title: "Merge pull request #42 from feat/sidebar",
      body: "Add the sidebar",
    })
  })

  it("takes the title and the number on a squash", () => {
    expect(defaultMergeMessage(pullRequest(), "squash")).toEqual({
      title: "Add the sidebar (#42)",
      body: "",
    })
  })
})

describe("chosenMergeMethod", () => {
  it("stays on the method picked while it is allowed", () => {
    expect(chosenMergeMethod("squash", { merge: true, squash: true })).toBe(
      "squash"
    )
  })

  it("falls back to the preferred method when the one picked is disallowed", () => {
    expect(chosenMergeMethod("merge", { merge: false, squash: true })).toBe(
      "squash"
    )
  })

  it("starts on the preferred method before any pick", () => {
    expect(chosenMergeMethod(null, { merge: true, squash: true })).toBe("merge")
  })

  it("has none when the repository allows neither", () => {
    expect(chosenMergeMethod("merge", { merge: false, squash: false })).toBe(
      null
    )
  })
})

describe("editedMergeMessage", () => {
  it("follows the method while untouched", () => {
    const untouched = { title: null, body: null }
    expect(editedMergeMessage(pullRequest(), "squash", untouched)).toEqual(
      defaultMergeMessage(pullRequest(), "squash")
    )
    expect(editedMergeMessage(pullRequest(), "merge", untouched)).toEqual(
      defaultMergeMessage(pullRequest(), "merge")
    )
  })

  it("keeps each part the user edited, the other following the method", () => {
    expect(
      editedMergeMessage(pullRequest(), "merge", {
        title: "Land the sidebar",
        body: null,
      })
    ).toEqual({ title: "Land the sidebar", body: "Add the sidebar" })
    expect(
      editedMergeMessage(pullRequest(), "squash", { title: null, body: "" })
    ).toEqual({ title: "Add the sidebar (#42)", body: "" })
  })
})

describe("canDeleteSourceBranch", () => {
  it("allows deleting a branch of the repository", () => {
    expect(canDeleteSourceBranch(pullRequest())).toBe(true)
  })

  it("never deletes a fork's branch", () => {
    expect(canDeleteSourceBranch(pullRequest(true))).toBe(false)
  })
})

describe("mergeRequestOf", () => {
  it("asks for the merge chosen, on the head the user saw, trimmed", () => {
    expect(mergeRequestOf(pullRequest(), CHOICE)).toEqual({
      ok: true,
      value: {
        number: 42,
        expectedHead: HEAD,
        method: "squash",
        message: { title: "Add the sidebar (#42)", body: "All of it." },
        deleteSourceBranch: "feat/sidebar",
      },
    })
  })

  it("keeps the source branch unless asked", () => {
    expect(
      mergeRequestOf(pullRequest(), { ...CHOICE, deleteSourceBranch: false })
    ).toMatchObject({ ok: true, value: { deleteSourceBranch: null } })
  })

  it("keeps a fork's branch even when asked to delete it", () => {
    expect(mergeRequestOf(pullRequest(true), CHOICE)).toMatchObject({
      ok: true,
      value: { deleteSourceBranch: null },
    })
  })

  it("refuses a blank title", () => {
    expect(
      mergeRequestOf(pullRequest(), {
        ...CHOICE,
        message: { title: "  ", body: "" },
      })
    ).toEqual({ ok: false, error: { kind: "empty-title" } })
  })
})
