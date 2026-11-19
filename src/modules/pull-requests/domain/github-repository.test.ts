import { describe, expect, it } from "vitest"

import {
  fullNameOf,
  parseGitHubRepository,
  remoteOriginOf,
} from "./github-repository"

describe("parseGitHubRepository", () => {
  it("accepts an owner and a name as GitHub writes them", () => {
    expect(parseGitHubRepository("octo-org", "hello.world_2")).toEqual({
      owner: "octo-org",
      name: "hello.world_2",
    })
  })

  it("accepts an Enterprise Managed User's login", () => {
    expect(parseGitHubRepository("ada_acme", "app")).not.toBeNull()
  })

  it.each([
    ["-octo", "hello"],
    ["octo", ""],
    ["", "hello"],
    ["o".repeat(40), "hello"],
    ["octo", "h".repeat(101)],
    ["octo", "."],
    ["octo", ".."],
    ["octo", "hello/world"],
    ["oc to", "hello"],
    ["octo", "hello?x=1"],
  ])("refuses %j / %j", (owner, name) => {
    expect(parseGitHubRepository(owner, name)).toBeNull()
  })
})

describe("fullNameOf", () => {
  it("writes owner/name", () => {
    const repository = parseGitHubRepository("octo", "hello")
    if (repository === null) throw new Error("fixture")

    expect(fullNameOf(repository)).toBe("octo/hello")
  })
})

describe("remoteOriginOf", () => {
  const OCTO_HELLO = {
    kind: "github",
    repository: { owner: "octo", name: "hello" },
  }

  it.each([
    "https://github.com/octo/hello.git",
    "https://github.com/octo/hello",
    "https://github.com/octo/hello/",
    "https://github.com/octo/hello.git/",
    "http://github.com/octo/hello",
    "https://ada@github.com/octo/hello.git",
    "https://GitHub.com/octo/hello",
    "https://www.github.com/octo/hello",
    "ssh://git@github.com/octo/hello.git",
    "ssh://git@ssh.github.com:443/octo/hello.git",
    "git+ssh://git@github.com/octo/hello.git",
    "git://github.com/octo/hello.git",
    "git@github.com:octo/hello.git",
    "git@github.com:octo/hello",
    "github.com:octo/hello.git",
    "git@github.com:/octo/hello.git",
    "  git@github.com:octo/hello.git\n",
  ])("reads %j as octo/hello", (url) => {
    expect(remoteOriginOf(url)).toEqual(OCTO_HELLO)
  })

  it("keeps a name that ends in .git once the suffix is gone", () => {
    expect(remoteOriginOf("git@github.com:octo/hello.git.git")).toEqual({
      kind: "github",
      repository: { owner: "octo", name: "hello.git" },
    })
  })

  it("says there is no origin", () => {
    expect(remoteOriginOf(null)).toEqual({ kind: "no-origin" })
  })

  it.each([
    "https://gitlab.com/octo/hello.git",
    "git@gitlab.com:octo/hello.git",
    "https://github.example.com/octo/hello.git",
    "https://notgithub.com/octo/hello",
    "/Users/vous/Projets/hello.git",
    "../hello.git",
    "file:///Users/vous/Projets/hello.git",
    "C:\\Users\\vous\\hello.git",
    "https://github.com/octo",
    "https://github.com/octo/hello/tree/main",
    "https://github.com/octo/..",
    "git@github.com:octo/",
    "",
  ])("reads %j as another host", (url) => {
    expect(remoteOriginOf(url)).toEqual({ kind: "other-host" })
  })
})
