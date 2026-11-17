import { describe, expect, it } from "vitest"

import { parseCloneUrl, parseFolderName } from "./clone-url"

describe("parseCloneUrl", () => {
  it.each([
    ["https://github.com/feelbat/canopee.git", "canopee"],
    ["https://github.com/feelbat/canopee", "canopee"],
    ["https://github.com/feelbat/canopee/", "canopee"],
    ["git@github.com:feelbat/canopee.git", "canopee"],
    ["git@gitlab.example.com:group/sub/lanterne", "lanterne"],
    ["ssh://git@example.com:2222/srv/git/lanterne.git", "lanterne"],
    ["  https://example.com/a/b.c.git  ", "b.c"],
  ])("clones %s into a folder named %s", (text, folderName) => {
    const parsed = parseCloneUrl(text)

    expect(parsed).toEqual({
      ok: true,
      value: { url: text.trim(), folderName },
    })
  })

  it.each(["", "   "])("says %j is empty", (text) => {
    expect(parseCloneUrl(text)).toEqual({ ok: false, error: "empty" })
  })

  it.each([
    "github.com/feelbat/canopee",
    "http://github.com/feelbat/canopee.git",
    "ftp://example.com/r.git",
    "/Users/vous/Projets/canopee",
    "https://github.com/feel bat/canopee",
    "file:///srv/canopee.git",
  ])("refuses %s, which is neither https nor ssh", (text) => {
    expect(parseCloneUrl(text)).toEqual({ ok: false, error: "unsupported" })
  })

  it.each(["https://github.com/", "https://github.com/.git", "git@host:/"])(
    "says %s names no repository",
    (text) => {
      expect(parseCloneUrl(text)).toEqual({
        ok: false,
        error: "no-repository-name",
      })
    }
  )
})

describe("parseFolderName", () => {
  it("accepts a name, trimmed", () => {
    expect(parseFolderName(" canopee ")).toEqual({
      ok: true,
      value: "canopee",
    })
  })

  it.each([
    ["", "empty"],
    ["a/b", "has-separator"],
    [".", "reserved"],
    ["..", "reserved"],
  ])("refuses %j: %s", (text, error) => {
    expect(parseFolderName(text)).toEqual({ ok: false, error })
  })
})
