import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"
import { parseRepositoryPath } from "@/modules/repositories/domain/path"

import { parseCommitSha } from "../../domain/commit"
import { DEFAULT_HISTORY_QUERY } from "../../domain/history-query"
import {
  fileFromSearch,
  pinnedFromSearch,
  queryFromSearch,
  selectionFromSearch,
  withQuery,
  withFile,
  withPinned,
  withSelection,
  withoutSelection,
} from "./history-search"

function path(text: string): RepositoryPath {
  const parsed = parseRepositoryPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

const CANOPEE = path("/Users/vous/Projets/canopee")
const SHA = parseCommitSha("9f3c2a1e5b7d4c8f0a6e2b1d3c5f7a9e8b0d2c4f")

describe("the history's address", () => {
  it("shows everything when nothing is written", () => {
    expect(queryFromSearch(new URLSearchParams())).toEqual(
      DEFAULT_HISTORY_QUERY
    )
  })

  it("writes only what differs from the default, and reads it back", () => {
    const query = { remotes: false, tags: true, text: "fix" }
    const search = withQuery(new URLSearchParams(), query)

    expect(search.toString()).toBe("q=fix&remotes=0")
    expect(queryFromSearch(search)).toEqual(query)
  })

  it("keeps the selection of the repository it belongs to", () => {
    const search = withSelection(new URLSearchParams(), CANOPEE, SHA)

    expect(selectionFromSearch(search, CANOPEE)).toBe(SHA)
    expect(
      selectionFromSearch(search, path("/Users/vous/Projets/lanterne"))
    ).toBeNull()
  })

  it("forgets a selection that is cleared or malformed", () => {
    const selected = withSelection(new URLSearchParams("q=a"), CANOPEE, SHA)
    const cleared = withSelection(selected, CANOPEE, null)

    expect(cleared.toString()).toBe("q=a")
    expect(
      selectionFromSearch(
        new URLSearchParams(`repo=${CANOPEE}&commit=HEAD`),
        CANOPEE
      )
    ).toBeNull()
  })

  it("opens a file of the selected commit, with where it came from", () => {
    const selected = withSelection(new URLSearchParams(), CANOPEE, SHA)
    const file = { path: "src/new name.ts", oldPath: "src/old.ts" }

    expect(fileFromSearch(withFile(selected, file), CANOPEE)).toEqual(file)
    expect(fileFromSearch(withFile(selected, null), CANOPEE)).toBeNull()
  })

  it("opens no file without a selected commit", () => {
    const search = withFile(new URLSearchParams(), {
      path: "a.ts",
      oldPath: null,
    })

    expect(fileFromSearch(search, CANOPEE)).toBeNull()
  })

  it("closes the file when another commit is selected", () => {
    const other = parseCommitSha("a".repeat(40))
    const open = withFile(withSelection(new URLSearchParams(), CANOPEE, SHA), {
      path: "a.ts",
      oldPath: null,
    })

    expect(
      fileFromSearch(withSelection(open, CANOPEE, SHA), CANOPEE)
    ).not.toBeNull()
    expect(
      fileFromSearch(withSelection(open, CANOPEE, other), CANOPEE)
    ).toBeNull()
  })

  it("selects a pinned row in place of a commit and its file", () => {
    if (SHA === null) throw new Error("fixture")
    const onFile = withFile(
      withSelection(new URLSearchParams(), CANOPEE, SHA),
      {
        path: "a.ts",
        oldPath: null,
      }
    )

    const pinned = withPinned(onFile, CANOPEE, "wip")

    expect(pinnedFromSearch(pinned, CANOPEE)).toBe("wip")
    expect(
      pinnedFromSearch(pinned, path("/Users/vous/Projets/lanterne"))
    ).toBeNull()
    expect(selectionFromSearch(pinned, CANOPEE)).toBeNull()
    expect(fileFromSearch(pinned, CANOPEE)).toBeNull()
  })

  it("leaves the pinned row once a commit is selected", () => {
    if (SHA === null) throw new Error("fixture")

    const search = withSelection(
      withPinned(new URLSearchParams(), CANOPEE, "wip"),
      CANOPEE,
      SHA
    )

    expect(pinnedFromSearch(search, CANOPEE)).toBeNull()
    expect(selectionFromSearch(search, CANOPEE)).toBe(SHA)
  })

  it("clears the commit, the pinned row and the file, the filter kept", () => {
    if (SHA === null) throw new Error("fixture")
    const query = { ...DEFAULT_HISTORY_QUERY, text: "theme" }
    const onFile = withFile(
      withSelection(withQuery(new URLSearchParams(), query), CANOPEE, SHA),
      { path: "b.ts", oldPath: "a.ts" }
    )

    for (const search of [onFile, withPinned(onFile, CANOPEE, "wip")]) {
      const cleared = withoutSelection(search)

      expect(selectionFromSearch(cleared, CANOPEE)).toBeNull()
      expect(pinnedFromSearch(cleared, CANOPEE)).toBeNull()
      expect(fileFromSearch(cleared, CANOPEE)).toBeNull()
      expect(queryFromSearch(cleared)).toEqual(query)
      expect(cleared.toString()).toBe("q=theme")
    }
  })
})
