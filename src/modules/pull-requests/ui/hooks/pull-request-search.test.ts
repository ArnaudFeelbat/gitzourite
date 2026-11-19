import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"

import { parsePullRequestNumber } from "../../domain/pull-request"
import {
  openPullRequestFromSearch,
  withoutPullRequest,
  withPullRequest,
  withPullRequestFile,
} from "./pull-request-search"

const { gitzourite } = MOCK_REPOSITORIES
const NUMBER = parsePullRequestNumber(48)

function opened(): URLSearchParams {
  if (NUMBER === null) throw new Error("fixture")
  return withPullRequest(
    new URLSearchParams("repo=x&commit=abc"),
    gitzourite.path,
    NUMBER
  )
}

describe("pull request search", () => {
  it("opens a pull request beside the history's parameters", () => {
    const search = opened()

    expect(openPullRequestFromSearch(search)).toEqual({
      repository: gitzourite.path,
      number: 48,
      file: null,
    })
    expect(search.get("commit")).toBe("abc")
  })

  it("opens and closes one of its files", () => {
    const withFile = withPullRequestFile(opened(), "src/a.ts")

    expect(openPullRequestFromSearch(withFile)?.file).toBe("src/a.ts")
    expect(
      openPullRequestFromSearch(withPullRequestFile(withFile, null))?.file
    ).toBeNull()
  })

  it("forgets the file when another pull request opens", () => {
    if (NUMBER === null) throw new Error("fixture")
    const search = withPullRequest(
      withPullRequestFile(opened(), "src/a.ts"),
      gitzourite.path,
      NUMBER
    )

    expect(openPullRequestFromSearch(search)?.file).toBeNull()
  })

  it("closes the pull request, leaving the history's parameters", () => {
    const search = withoutPullRequest(withPullRequestFile(opened(), "a"))

    expect(openPullRequestFromSearch(search)).toBeNull()
    expect(search.toString()).toBe("repo=x&commit=abc")
  })

  it.each(["", "0", "-3", "4.5", "1e2", "abc"])(
    "reads no pull request from the number %j",
    (number) => {
      expect(
        openPullRequestFromSearch(
          new URLSearchParams({ prRepo: gitzourite.path, pr: number })
        )
      ).toBeNull()
    }
  )
})
