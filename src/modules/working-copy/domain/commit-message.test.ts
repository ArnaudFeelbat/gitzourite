import { describe, expect, it } from "vitest"

import {
  characterCount,
  commitMessageHints,
  messageFields,
  parseCommitMessage,
} from "./commit-message"

describe("parseCommitMessage", () => {
  it("trims the summary and the blank edges of the description", () => {
    expect(
      parseCommitMessage("  Add the tabs \n", "\n\n  - one\n  - two\n\n")
    ).toEqual({
      ok: true,
      value: { summary: "Add the tabs", description: "  - one\n  - two" },
    })
  })

  it("refuses a blank summary", () => {
    expect(parseCommitMessage(" \t", "a description")).toEqual({
      ok: false,
      error: { kind: "summary-missing" },
    })
  })

  it("keeps lines starting with # in the description", () => {
    expect(parseCommitMessage("x", "# not a comment")).toMatchObject({
      ok: true,
      value: { description: "# not a comment" },
    })
  })
})

describe("commitMessageHints", () => {
  it("has nothing to say about a message within the conventions", () => {
    expect(commitMessageHints("a".repeat(50), "b".repeat(72))).toEqual([])
  })

  it("points at a long summary and the first long body line", () => {
    expect(
      commitMessageHints("a".repeat(51), `short\n${"b".repeat(73)}\nc`)
    ).toEqual([
      { kind: "summary-long", length: 51 },
      { kind: "body-line-long", line: 2 },
    ])
  })

  it("counts characters as a person does", () => {
    expect(characterCount("été 🚀")).toBe(5)
    expect(characterCount("e\u0301 👩‍💻")).toBe(3)
    expect(commitMessageHints("🚀".repeat(50), "")).toEqual([])
  })
})

describe("messageFields", () => {
  it("splits the first line from the body", () => {
    expect(
      messageFields("Fix the tabs\n\nThey closed twice.\n\nAgain.")
    ).toEqual({
      summary: "Fix the tabs",
      description: "They closed twice.\n\nAgain.",
    })
  })

  it("reads a one-line message and Windows line ends", () => {
    expect(messageFields("Only a summary")).toEqual({
      summary: "Only a summary",
      description: "",
    })
    expect(messageFields("A\r\n\r\nB")).toEqual({
      summary: "A",
      description: "B",
    })
  })
})
