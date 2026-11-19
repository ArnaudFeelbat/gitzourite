import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import { tipsByCommit, type RepositoryRefs } from "./refs"

function sha(digit: string): CommitSha {
  const parsed = parseCommitSha(digit.repeat(40))
  if (parsed === null) throw new Error("fixture")
  return parsed
}

const REFS: RepositoryRefs = {
  head: { kind: "branch", name: "main", sha: sha("1") },
  refs: [
    { kind: "local-branch", name: "feat/graph", target: sha("2") },
    { kind: "local-branch", name: "main", target: sha("1") },
    { kind: "remote-branch", name: "origin/main", target: sha("1") },
    { kind: "remote-branch", name: "origin/feat/graph", target: sha("3") },
    { kind: "remote-branch", name: "origin/feat/remote", target: sha("1") },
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

  it("marks nothing for an unborn branch", () => {
    const tips = tipsByCommit(
      { head: { kind: "unborn", branch: "main" }, refs: [] },
      { remotes: true, tags: true }
    )

    expect(tips.size).toBe(0)
  })
})
