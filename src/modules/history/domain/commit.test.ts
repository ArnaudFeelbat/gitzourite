import { describe, expect, it } from "vitest"

import { parseCommitSha, shortSha, splitMessage } from "./commit"

const SHA1 = "9f3c2a1e5b7d4c8f0a6e2b1d3c5f7a9e8b0d2c4f"

describe("parseCommitSha", () => {
  it.each([SHA1, "a".repeat(64)])("accepts a full id %s", (text) => {
    expect(parseCommitSha(text)).toBe(text)
  })

  it.each(["", "9f3c2a1", SHA1.toUpperCase(), `${SHA1}0`, "z".repeat(40)])(
    "refuses %j",
    (text) => {
      expect(parseCommitSha(text)).toBeNull()
    }
  )
})

describe("shortSha", () => {
  it("abbreviates as git does", () => {
    const sha = parseCommitSha(SHA1)
    if (sha === null) throw new Error("fixture")

    expect(shortSha(sha)).toBe("9f3c2a1")
  })
})

describe("splitMessage", () => {
  it("splits the summary from the body at the first blank line", () => {
    expect(
      splitMessage("Add the graph\n\nIt draws lanes.\n\nAnd colours.")
    ).toEqual({
      summary: "Add the graph",
      body: "It draws lanes.\n\nAnd colours.",
    })
  })

  it("joins a first paragraph of several lines, as git does", () => {
    expect(splitMessage("Add the\ngraph\n\nBody")).toEqual({
      summary: "Add the graph",
      body: "Body",
    })
  })

  it("gives a one-line message no body", () => {
    expect(splitMessage("Fix typo")).toEqual({ summary: "Fix typo", body: "" })
  })

  it("reads Windows line endings", () => {
    expect(splitMessage("Fix\r\n\r\nWhy")).toEqual({
      summary: "Fix",
      body: "Why",
    })
  })
})
