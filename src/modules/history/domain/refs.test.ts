import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import { labelsByCommit, type RepositoryRefs } from "./refs"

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
    { kind: "tag", name: "v1.0", target: sha("1") },
  ],
}

describe("labelsByCommit", () => {
  it("puts HEAD's branch first, then branches, remotes and tags", () => {
    const labels = labelsByCommit(REFS, { remotes: true, tags: true })

    expect(labels.get(sha("1"))).toEqual([
      { kind: "head-branch", name: "main" },
      { kind: "remote-branch", name: "origin/main" },
      { kind: "tag", name: "v1.0" },
    ])
    expect(labels.get(sha("2"))).toEqual([
      { kind: "local-branch", name: "feat/graph" },
    ])
  })

  it("leaves out the remote branches and tags the history hides", () => {
    const labels = labelsByCommit(REFS, { remotes: false, tags: false })

    expect(labels.get(sha("1"))).toEqual([
      { kind: "head-branch", name: "main" },
    ])
  })

  it("marks a detached HEAD on its commit", () => {
    const labels = labelsByCommit(
      { head: { kind: "detached", sha: sha("3") }, refs: [] },
      { remotes: true, tags: true }
    )

    expect(labels.get(sha("3"))).toEqual([{ kind: "detached-head" }])
  })

  it("marks nothing for an unborn branch", () => {
    const labels = labelsByCommit(
      { head: { kind: "unborn", branch: "main" }, refs: [] },
      { remotes: true, tags: true }
    )

    expect(labels.size).toBe(0)
  })
})
