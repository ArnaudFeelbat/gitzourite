import { describe, expect, it } from "vitest"

import {
  childFolder,
  folderOfRepository,
  folderNameOf,
  parentFolderOf,
  parseFolderPath,
  parseRepositoryPath,
} from "./path"

describe("parseRepositoryPath", () => {
  it("accepts an absolute path", () => {
    expect(parseRepositoryPath("/Users/vous/Projets/canopee")).toBe(
      "/Users/vous/Projets/canopee"
    )
  })

  it("drops trailing separators, so one folder has one path", () => {
    expect(parseRepositoryPath("/Users/vous/Projets/canopee//")).toBe(
      "/Users/vous/Projets/canopee"
    )
  })

  it("keeps the root as it is", () => {
    expect(parseRepositoryPath("/")).toBe("/")
  })

  it.each(["", "Projets/canopee", "~/Projets", "/tmp/a\0b"])(
    "refuses %j, which is not an absolute path",
    (text) => {
      expect(parseRepositoryPath(text)).toBeNull()
    }
  )
})

describe("parseFolderPath", () => {
  it("follows the same rule", () => {
    expect(parseFolderPath("/Users/vous/")).toBe("/Users/vous")
    expect(parseFolderPath("vous")).toBeNull()
  })
})

describe("childFolder", () => {
  it("joins a folder and a name", () => {
    const parent = parseFolderPath("/Users/vous/Projets")
    if (parent === null) throw new Error("fixture")

    expect(childFolder(parent, "canopee")).toBe("/Users/vous/Projets/canopee")
  })

  it("does not double the root's separator", () => {
    const root = parseFolderPath("/")
    if (root === null) throw new Error("fixture")

    expect(childFolder(root, "srv")).toBe("/srv")
  })
})

describe("folderNameOf", () => {
  it("is the last segment", () => {
    const path = parseRepositoryPath("/Users/vous/Projets/canopee")
    if (path === null) throw new Error("fixture")

    expect(folderNameOf(path)).toBe("canopee")
  })
})

describe("folderOfRepository", () => {
  it("is the same path", () => {
    const path = parseRepositoryPath("/Users/vous/Projets/canopee")
    if (path === null) throw new Error("fixture")

    expect(folderOfRepository(path)).toBe("/Users/vous/Projets/canopee")
  })
})

describe("parentFolderOf", () => {
  it("is the folder that holds a repository", () => {
    const repository = parseRepositoryPath("/Users/vous/Projets/canopee")
    if (repository === null) throw new Error("fixture")

    expect(parentFolderOf(repository)).toBe("/Users/vous/Projets")
  })

  it("is the root for a folder at the root, and for the root", () => {
    const top = parseRepositoryPath("/canopee")
    const root = parseRepositoryPath("/")
    if (top === null || root === null) throw new Error("fixture")

    expect(parentFolderOf(top)).toBe("/")
    expect(parentFolderOf(root)).toBe("/")
  })
})
