import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import {
  isSelected,
  rangeSelection,
  singleSelection,
  toggleCommit,
} from "./selection"

function sha(digit: number): CommitSha {
  const parsed = parseCommitSha(String(digit).repeat(40))
  if (parsed === null) throw new Error("fixture")
  return parsed
}

const ORDER = [1, 2, 3, 4, 5, 6].map(sha)

describe("toggleCommit", () => {
  it("adds a commit not selected, and removes it again", () => {
    const added = toggleCommit(singleSelection(sha(2)), sha(5), ORDER)
    expect(added).toEqual({ primary: sha(2), extras: new Set([sha(5)]) })

    expect(toggleCommit(added, sha(5), ORDER)).toEqual(singleSelection(sha(2)))
  })

  it("keeps the last commit selected", () => {
    const alone = singleSelection(sha(3))

    expect(toggleCommit(alone, sha(3), ORDER)).toBe(alone)
  })

  it("moves the primary to the nearest commit still selected, the newer on a tie", () => {
    const selection = {
      primary: sha(3),
      extras: new Set([sha(1), sha(5), sha(6)]),
    }

    expect(toggleCommit(selection, sha(3), ORDER)).toEqual({
      primary: sha(1),
      extras: new Set([sha(5), sha(6)]),
    })
    expect(
      toggleCommit(
        { ...selection, extras: new Set([sha(6), sha(4)]) },
        sha(3),
        ORDER
      )
    ).toEqual({ primary: sha(4), extras: new Set([sha(6)]) })
  })
})

describe("rangeSelection", () => {
  it("selects every commit from the primary to the one clicked, either way", () => {
    expect(rangeSelection(sha(2), sha(4), ORDER)).toEqual({
      primary: sha(2),
      extras: new Set([sha(3), sha(4)]),
    })
    expect(rangeSelection(sha(5), sha(3), ORDER)).toEqual({
      primary: sha(5),
      extras: new Set([sha(3), sha(4)]),
    })
  })

  it("selects nothing more when a commit is not listed", () => {
    expect(rangeSelection(sha(2), sha(9), ORDER)).toEqual(
      singleSelection(sha(2))
    )
  })
})

describe("isSelected", () => {
  it("holds the primary and the extras", () => {
    const selection = { primary: sha(1), extras: new Set([sha(3)]) }

    expect(ORDER.filter((commit) => isSelected(selection, commit))).toEqual([
      sha(1),
      sha(3),
    ])
  })
})
