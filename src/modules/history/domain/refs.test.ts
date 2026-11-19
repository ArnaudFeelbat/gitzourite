import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import { branchesByCommit, tipsByCommit, type RepositoryRefs } from "./refs"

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

  it("marks nothing for an unborn branch", () => {
    const tips = tipsByCommit(
      { head: { kind: "unborn", branch: "main" }, refs: [] },
      { remotes: true, tags: true }
    )

    expect(tips.size).toBe(0)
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
