import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import {
  branchesByCommit,
  tagsByCommit,
  tipCheckout,
  tipsByCommit,
  type RepositoryRefs,
} from "./refs"

function sha(digit: string): CommitSha {
  const parsed = parseCommitSha(digit.repeat(40))
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function remoteRef(
  remote: string,
  branch: string,
  target: CommitSha
): RepositoryRefs["refs"][number] {
  return {
    kind: "remote-branch",
    name: `${remote}/${branch}`,
    target,
    remote,
    branch,
  }
}

const REFS: RepositoryRefs = {
  head: { kind: "branch", name: "main", sha: sha("1") },
  refs: [
    {
      kind: "local-branch",
      name: "feat/graph",
      target: sha("2"),
      upstream: null,
    },
    {
      kind: "local-branch",
      name: "main",
      target: sha("1"),
      upstream: { remote: "origin", name: "main" },
    },
    remoteRef("origin", "main", sha("1")),
    remoteRef("origin", "feat/graph", sha("3")),
    remoteRef("origin", "feat/remote", sha("1")),
    { kind: "tag", name: "v1.0", target: sha("1") },
  ],
}

describe("tipsByCommit", () => {
  it("joins a local branch and its remote on the same commit, HEAD's first", () => {
    const tips = tipsByCommit(REFS, { remotes: true, tags: true })

    expect(tips.get(sha("1"))).toEqual([
      {
        kind: "branch",
        name: "main",
        isHead: true,
        local: true,
        remotes: ["origin/main"],
      },
      {
        kind: "branch",
        name: "feat/remote",
        isHead: false,
        local: false,
        remotes: ["origin/feat/remote"],
      },
      { kind: "tag", name: "v1.0" },
    ])
  })

  it("keeps a branch and its remote apart when they have diverged", () => {
    const tips = tipsByCommit(REFS, { remotes: true, tags: true })

    expect(tips.get(sha("2"))).toEqual([
      {
        kind: "branch",
        name: "feat/graph",
        isHead: false,
        local: true,
        remotes: [],
      },
    ])
    expect(tips.get(sha("3"))).toEqual([
      {
        kind: "branch",
        name: "feat/graph",
        isHead: false,
        local: false,
        remotes: ["origin/feat/graph"],
      },
    ])
  })

  it("leaves out the remote branches and tags the history hides", () => {
    const tips = tipsByCommit(REFS, { remotes: false, tags: false })

    expect(tips.get(sha("1"))).toEqual([
      { kind: "branch", name: "main", isHead: true, local: true, remotes: [] },
    ])
    expect(tips.has(sha("3"))).toBe(false)
  })

  it("marks a detached HEAD on its commit", () => {
    const tips = tipsByCommit(
      { head: { kind: "detached", sha: sha("3") }, refs: [] },
      { remotes: true, tags: true }
    )

    expect(tips.get(sha("3"))).toEqual([{ kind: "detached-head" }])
  })

  it("names a remote branch without its remote, even one with a slash", () => {
    const tips = tipsByCommit(
      {
        head: { kind: "detached", sha: sha("3") },
        refs: [remoteRef("team/a", "feat/x", sha("4"))],
      },
      { remotes: true, tags: true }
    )

    expect(tips.get(sha("4"))).toEqual([
      {
        kind: "branch",
        name: "feat/x",
        isHead: false,
        local: false,
        remotes: ["team/a/feat/x"],
      },
    ])
  })

  it("marks a local branch checked out in another work tree, never HEAD's", () => {
    const tips = tipsByCommit(
      REFS,
      { remotes: false, tags: false },
      new Map([
        ["main", "/projets/gitzourite"],
        ["feat/graph", "/projets/gitzourite-graph"],
      ])
    )

    expect(tips.get(sha("1"))).toEqual([
      { kind: "branch", name: "main", isHead: true, local: true, remotes: [] },
    ])
    expect(tips.get(sha("2"))).toEqual([
      {
        kind: "branch",
        name: "feat/graph",
        isHead: false,
        local: true,
        remotes: [],
        worktree: "/projets/gitzourite-graph",
      },
    ])
  })

  it("marks nothing for an unborn branch", () => {
    const tips = tipsByCommit(
      { head: { kind: "unborn", branch: "main" }, refs: [] },
      { remotes: true, tags: true }
    )

    expect(tips.size).toBe(0)
  })
})

describe("tagsByCommit", () => {
  it("lists the tags on each commit, in refname order", () => {
    const tags = tagsByCommit(
      {
        ...REFS,
        refs: [...REFS.refs, { kind: "tag", name: "v1.1", target: sha("1") }],
      },
      { tags: true }
    )

    expect(tags.get(sha("1"))).toEqual(["v1.0", "v1.1"])
    expect(tags.has(sha("2"))).toBe(false)
  })

  it("lists none while the history hides tags", () => {
    expect(tagsByCommit(REFS, { tags: false }).size).toBe(0)
  })
})

describe("branchesByCommit", () => {
  it("lists the local and remote branches on each commit, HEAD's marked", () => {
    const branches = branchesByCommit(REFS, { remotes: true })

    expect(branches.get(sha("1"))).toEqual({
      local: [
        {
          name: "main",
          isHead: true,
          upstream: { remote: "origin", name: "main" },
        },
      ],
      remote: [
        { remote: "origin", name: "main" },
        { remote: "origin", name: "feat/remote" },
      ],
    })
    expect(branches.get(sha("2"))).toEqual({
      local: [{ name: "feat/graph", isHead: false, upstream: null }],
      remote: [],
    })
    expect(branches.get(sha("3"))).toEqual({
      local: [],
      remote: [{ remote: "origin", name: "feat/graph" }],
    })
  })

  it("leaves out the remote branches the history hides", () => {
    const branches = branchesByCommit(REFS, { remotes: false })

    expect(branches.get(sha("1"))?.remote).toEqual([])
    expect(branches.has(sha("3"))).toBe(false)
  })

  it("marks no branch as HEAD's when HEAD is detached", () => {
    const branches = branchesByCommit(
      { ...REFS, head: { kind: "detached", sha: sha("1") } },
      { remotes: false }
    )

    expect(branches.get(sha("1"))?.local).toEqual([
      {
        name: "main",
        isHead: false,
        upstream: { remote: "origin", name: "main" },
      },
    ])
  })
})

describe("tipCheckout", () => {
  const branches = branchesByCommit(REFS, { remotes: true })

  /** The tip of `sha` named so. */
  function tipNamed(name: string, sha: CommitSha, refs = REFS) {
    const tip = tipsByCommit(refs, { remotes: true, tags: true })
      .get(sha)
      ?.find((candidate) => "name" in candidate && candidate.name === name)
    if (tip === undefined) throw new Error(`no tip ${name}`)
    return tip
  }

  it("checks out the local branch of a label that has one", () => {
    expect(
      tipCheckout(
        tipNamed("feat/graph", sha("2")),
        sha("2"),
        branches,
        REFS.head
      )
    ).toEqual({ kind: "local", name: "feat/graph" })
  })

  it("checks out the remote branch of a label only on a remote", () => {
    expect(
      tipCheckout(
        tipNamed("feat/graph", sha("3")),
        sha("3"),
        branches,
        REFS.head
      )
    ).toEqual({ kind: "remote", remote: "origin", name: "feat/graph" })
  })

  it("checks out nothing for the branch checked out, a detached HEAD or a tag", () => {
    expect(
      tipCheckout(tipNamed("main", sha("1")), sha("1"), branches, REFS.head)
    ).toBeNull()
    expect(
      tipCheckout(tipNamed("v1.0", sha("1")), sha("1"), branches, REFS.head)
    ).toBeNull()
    expect(
      tipCheckout({ kind: "detached-head" }, sha("1"), branches, REFS.head)
    ).toBeNull()
  })

  it("prefers the remote HEAD's branch tracks, then origin, among several", () => {
    const refs: RepositoryRefs = {
      head: { kind: "branch", name: "main", sha: sha("1") },
      refs: [
        {
          kind: "local-branch",
          name: "main",
          target: sha("1"),
          upstream: { remote: "upstream", name: "main" },
        },
        remoteRef("fork", "feat/x", sha("4")),
        remoteRef("origin", "feat/x", sha("4")),
        remoteRef("upstream", "feat/x", sha("4")),
      ],
    }
    const several = branchesByCommit(refs, { remotes: true })
    const tip = tipNamed("feat/x", sha("4"), refs)

    expect(tipCheckout(tip, sha("4"), several, refs.head)).toEqual({
      kind: "remote",
      remote: "upstream",
      name: "feat/x",
    })
    expect(
      tipCheckout(tip, sha("4"), several, { kind: "detached", sha: sha("1") })
    ).toEqual({ kind: "remote", remote: "origin", name: "feat/x" })
  })
})
