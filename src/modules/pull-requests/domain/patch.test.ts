import { describe, expect, it } from "vitest"

import { fileDiffOf, parsePatch, type PatchedFile } from "./patch"

const TWO_HUNKS = [
  "@@ -1,3 +1,4 @@ import",
  ' import { z } from "zod"',
  "-const A = 1",
  "+const A = 2",
  "+const B = 3",
  " ",
  "@@ -10,2 +11,2 @@ function main",
  " main()",
  "-exit()",
  "+exit(0)",
].join("\n")

describe("parsePatch", () => {
  it("numbers the lines of every hunk on both sides", () => {
    expect(parsePatch(TWO_HUNKS)).toEqual({
      kind: "text",
      truncated: false,
      hunks: [
        {
          header: "@@ -1,3 +1,4 @@ import",
          lines: [
            {
              kind: "context",
              content: 'import { z } from "zod"',
              oldNumber: 1,
              newNumber: 1,
              noNewline: false,
            },
            {
              kind: "deletion",
              content: "const A = 1",
              oldNumber: 2,
              newNumber: null,
              noNewline: false,
            },
            {
              kind: "addition",
              content: "const A = 2",
              oldNumber: null,
              newNumber: 2,
              noNewline: false,
            },
            {
              kind: "addition",
              content: "const B = 3",
              oldNumber: null,
              newNumber: 3,
              noNewline: false,
            },
            {
              kind: "context",
              content: "",
              oldNumber: 3,
              newNumber: 4,
              noNewline: false,
            },
          ],
        },
        {
          header: "@@ -10,2 +11,2 @@ function main",
          lines: [
            {
              kind: "context",
              content: "main()",
              oldNumber: 10,
              newNumber: 11,
              noNewline: false,
            },
            {
              kind: "deletion",
              content: "exit()",
              oldNumber: 11,
              newNumber: null,
              noNewline: false,
            },
            {
              kind: "addition",
              content: "exit(0)",
              oldNumber: null,
              newNumber: 12,
              noNewline: false,
            },
          ],
        },
      ],
    })
  })

  it("reads a count left out as one line", () => {
    expect(parsePatch("@@ -3 +3 @@\n-a\n+b")).toMatchObject({
      hunks: [
        {
          lines: [
            { kind: "deletion", oldNumber: 3 },
            { kind: "addition", newNumber: 3 },
          ],
        },
      ],
    })
  })

  it("marks the line before a no-newline marker", () => {
    const diff = parsePatch(
      "@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file"
    )

    expect(diff).toMatchObject({
      hunks: [
        {
          lines: [
            { kind: "deletion", content: "old", noNewline: true },
            { kind: "addition", content: "new", noNewline: true },
          ],
        },
      ],
    })
  })

  it("does not take a trailing newline for a line of the file", () => {
    const diff = parsePatch("@@ -1 +1 @@\n-a\n+b\n")

    expect(
      diff?.kind === "text" ? diff.hunks[0]?.lines.length : undefined
    ).toBe(2)
  })

  it("reads an empty line inside a hunk as context whose space was trimmed", () => {
    expect(parsePatch("@@ -1,3 +1,3 @@\n a\n\n-b\n+c")).toMatchObject({
      hunks: [
        {
          lines: [
            { kind: "context", content: "a" },
            { kind: "context", content: "", oldNumber: 2, newNumber: 2 },
            { kind: "deletion", content: "b" },
            { kind: "addition", content: "c" },
          ],
        },
      ],
    })
  })

  it("reads a new empty file's hunk", () => {
    expect(parsePatch("@@ -0,0 +1 @@\n+only")).toMatchObject({
      hunks: [{ lines: [{ kind: "addition", newNumber: 1 }] }],
    })
  })

  it.each([
    ["no hunk header", "-a\n+b"],
    ["a malformed header", "@@ -1,2 @@\n a"],
    ["a line of an unknown kind", "@@ -1,2 +1,2 @@\n a\n*b"],
    ["a hunk shorter than its header says", "@@ -1,3 +1,3 @@\n a\n b"],
    ["text after the last hunk", "@@ -1 +1 @@\n-a\n+b\ngarbage"],
    ["an empty patch", ""],
  ])("refuses %s", (_, patch) => {
    expect(parsePatch(patch)).toBeNull()
  })
})

function file(overrides: Partial<PatchedFile>): PatchedFile {
  return {
    status: "modified",
    patch: null,
    additions: 0,
    deletions: 0,
    ...overrides,
  }
}

describe("fileDiffOf", () => {
  it("parses the patch GitHub sent", () => {
    expect(
      fileDiffOf(file({ patch: "@@ -1 +1 @@\n-a\n+b", additions: 1 }))
    ).toMatchObject({ kind: "text", truncated: false, hunks: [{}] })
  })

  it("reads a file without patch or counted line as binary", () => {
    expect(fileDiffOf(file({ status: "added" }))).toEqual({ kind: "binary" })
  })

  it("reads a file with lines but no patch as cut short: its diff is too large", () => {
    expect(fileDiffOf(file({ additions: 24_000 }))).toEqual({
      kind: "text",
      hunks: [],
      truncated: true,
    })
  })

  it.each(["renamed", "copied", "unchanged"] as const)(
    "reads a %s file without patch as no line changed",
    (status) => {
      expect(fileDiffOf(file({ status }))).toEqual({
        kind: "text",
        hunks: [],
        truncated: false,
      })
    }
  )

  it("reads an empty patch as no patch", () => {
    expect(fileDiffOf(file({ status: "renamed", patch: "" }))).toEqual({
      kind: "text",
      hunks: [],
      truncated: false,
    })
  })

  it("is null for a patch that is not a unified diff", () => {
    expect(fileDiffOf(file({ patch: "Binary files differ" }))).toBeNull()
  })
})
