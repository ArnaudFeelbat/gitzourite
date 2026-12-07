import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import { laneBranchByCommit } from "./lane-branch"
import type { GraphCommit } from "./lane-layout"
import type { RefTip } from "./refs"

/** A fake full sha from a short name, so tests read as letters. */
function sha(name: string): CommitSha {
  const hex = Array.from({ length: name.length }, (_, index) =>
    name.charCodeAt(index).toString(16)
  )
    .join("")
    .padEnd(40, "0")
  const parsed = parseCommitSha(hex)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

/** `"m:a,b"` is commit m with parents a then b. */
function graph(...lines: string[]): GraphCommit[] {
  return lines.map((line) => {
    const [name = "", parents = ""] = line.split(":")
    return {
      sha: sha(name),
      parents: parents === "" ? [] : parents.split(",").map(sha),
      kind: "commit",
    }
  })
}

function local(name: string, isHead = false): RefTip {
  return { kind: "branch", name, isHead, local: true, remotes: [] }
}

function remoteOnly(name: string): RefTip {
  return {
    kind: "branch",
    name,
    isHead: false,
    local: false,
    remotes: [`origin/${name}`],
  }
}

function tipsAt(
  ...entries: [string, RefTip[]][]
): ReadonlyMap<CommitSha, readonly RefTip[]> {
  return new Map(entries.map(([name, tips]) => [sha(name), tips]))
}

/** Each commit's lane branch as `commit=branch@tip commit`, by name. */
function owners(
  commits: readonly GraphCommit[],
  tips: ReadonlyMap<CommitSha, readonly RefTip[]>,
  names: readonly string[]
): Record<string, string> {
  const lanes = laneBranchByCommit(commits, tips)
  const nameOf = (target: CommitSha) =>
    names.find((name) => sha(name) === target) ?? "?"
  return Object.fromEntries(
    names.flatMap((name) => {
      const lane = lanes.get(sha(name))
      if (lane === undefined) return []
      const label = lane.tip.kind === "branch" ? lane.tip.name : lane.tip.kind
      return [[name, `${label}@${nameOf(lane.at)}`]]
    })
  )
}

describe("laneBranchByCommit", () => {
  it("gives a linear history to the branch at its top", () => {
    const commits = graph("c:b", "b:a", "a")

    expect(
      owners(commits, tipsAt(["c", [local("main", true)]]), ["c", "b", "a"])
    ).toEqual({ c: "main@c", b: "main@c", a: "main@c" })
  })

  it("leaves a merge's second parent to the merged branch's lane", () => {
    // m merges f into main; f's branch is still there.
    const commits = graph("m:b,f", "f:e", "b:a", "e:a", "a")
    const tips = tipsAt(["m", [local("main", true)]], ["f", [local("feat")]])

    expect(owners(commits, tips, ["m", "f", "b", "e", "a"])).toEqual({
      m: "main@m",
      b: "main@m",
      a: "main@m",
      f: "feat@f",
      e: "feat@f",
    })
  })

  it("leaves a merged branch's commits unnamed once the branch is gone", () => {
    const commits = graph("m:b,f", "f:a", "b:a", "a")

    expect(
      owners(commits, tipsAt(["m", [local("main")]]), ["m", "f", "b", "a"])
    ).toEqual({ m: "main@m", b: "main@m", a: "main@m" })
  })

  it("gives a commit with two tips to the one the ref column shows first", () => {
    const commits = graph("b:a", "a")
    const tips = tipsAt([
      "b",
      [{ kind: "tag", name: "v1.0" }, local("develop", true), local("main")],
    ])

    expect(owners(commits, tips, ["b", "a"])).toEqual({
      b: "develop@b",
      a: "develop@b",
    })
  })

  it("lets a detached HEAD own its lane, but never a tag", () => {
    const commits = graph("d:a", "t:a", "a")
    const tips = tipsAt(
      ["d", [{ kind: "detached-head" }]],
      ["t", [{ kind: "tag", name: "v1.0" }]]
    )

    expect(owners(commits, tips, ["d", "t", "a"])).toEqual({
      d: "detached-head@d",
      a: "detached-head@d",
    })
  })

  it("names a remote-only branch's lane after it", () => {
    const commits = graph("r:a", "b:a", "a")
    const tips = tipsAt(
      ["r", [remoteOnly("feat/remote")]],
      ["b", [local("main")]]
    )

    expect(owners(commits, tips, ["r", "b", "a"])).toEqual({
      r: "feat/remote@r",
      a: "feat/remote@r",
      b: "main@b",
    })
  })

  it("names nothing for a branch whose tip is not loaded", () => {
    // The page holds b and a; the tip at c is beyond it.
    const commits = graph("b:a", "a")

    expect(owners(commits, tipsAt(["c", [local("main")]]), ["b", "a"])).toEqual(
      {}
    )
  })

  it("stops a branch behind another at the commit the first one claimed", () => {
    // main is ahead of feat: feat's tip sits on main's lane.
    const commits = graph("c:b", "b:a", "a")
    const tips = tipsAt(["c", [local("main")]], ["b", [local("feat")]])

    expect(owners(commits, tips, ["c", "b", "a"])).toEqual({
      c: "main@c",
      b: "main@c",
      a: "main@c",
    })
  })
})
