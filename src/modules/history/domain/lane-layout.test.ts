import { describe, expect, it } from "vitest"

import { parseCommitSha, type CommitSha } from "./commit"
import {
  LANE_COLOUR_COUNT,
  layoutGraph,
  type GraphCommit,
  type GraphRow,
} from "./lane-layout"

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

/**
 * `"m:a,b"` is commit m with parents a then b; `"*s:b"` is a stash s on
 * its base b.
 */
function graph(...lines: string[]): GraphCommit[] {
  return lines.map((line) => {
    const stash = line.startsWith("*")
    const [name = "", parents = ""] = line.replace(/^\*/, "").split(":")
    return {
      sha: sha(name),
      parents: parents === "" ? [] : parents.split(",").map(sha),
      kind: stash ? "stash" : "commit",
    }
  })
}

/** A row's lines as `from>to/kind`, ending in `~` when dashed, ignoring colours. */
function shape(row: GraphRow | undefined) {
  if (row === undefined) throw new Error("no such row")
  const text = (segments: GraphRow["top"]) =>
    segments.map(
      ({ from, to, kind, line }) =>
        `${from}>${to}/${kind}${line === "dashed" ? "~" : ""}`
    )
  return { column: row.column, top: text(row.top), bottom: text(row.bottom) }
}

describe("layoutGraph", () => {
  it("lays a linear history down one column", () => {
    const { rows, columns } = layoutGraph(graph("c:b", "b:a", "a:"))

    expect(rows.map(shape)).toEqual([
      { column: 0, top: [], bottom: ["0>0/straight"] },
      { column: 0, top: ["0>0/straight"], bottom: ["0>0/straight"] },
      { column: 0, top: ["0>0/straight"], bottom: [] },
    ])
    expect(columns).toBe(1)
    expect(new Set(rows.map((row) => row.colour)).size).toBe(1)
  })

  it("opens a lane for a merge's second parent, and closes it at the fork", () => {
    // m merges f into the line of b; both come from a.
    const { rows, columns } = layoutGraph(graph("m:b,f", "f:a", "b:a", "a:"))

    expect(rows.map(shape)).toEqual([
      { column: 0, top: [], bottom: ["0>0/straight", "0>1/merge-in"] },
      {
        column: 1,
        top: ["0>0/straight", "1>1/straight"],
        bottom: ["0>0/straight", "1>1/straight"],
      },
      {
        column: 0,
        top: ["0>0/straight", "1>1/straight"],
        bottom: ["0>0/straight", "1>1/straight"],
      },
      { column: 0, top: ["0>0/straight", "1>0/branch-out"], bottom: [] },
    ])
    expect(columns).toBe(2)
  })

  it("colours a merge line like the lane it reaches", () => {
    const { rows } = layoutGraph(graph("m:b,f", "f:a", "b:a", "a:"))
    const merge = rows[0]?.bottom.find(({ kind }) => kind === "merge-in")

    expect(merge?.colour).toBe(rows[1]?.colour)
    expect(rows[0]?.colour).not.toBe(rows[1]?.colour)
  })

  it("starts each branch tip in the leftmost free column", () => {
    // Two branches whose tips both come before their common ancestor.
    const { rows } = layoutGraph(graph("x:a", "y:a", "a:"))

    expect(rows.map((row) => row.column)).toEqual([0, 1, 0])
    expect(shape(rows[2]).top).toEqual(["0>0/straight", "1>0/branch-out"])
  })

  it("reuses a column freed by an earlier fork", () => {
    const { rows, columns } = layoutGraph(
      graph("x:a", "y:a", "a:r", "z:r", "r:")
    )

    // y's column frees at a, so z, a new tip, takes it back.
    expect(rows.map((row) => row.column)).toEqual([0, 1, 0, 1, 0])
    expect(columns).toBe(2)
  })

  it("gives an octopus merge one lane per extra parent", () => {
    const { rows, columns } = layoutGraph(
      graph("o:a,b,c", "c:r", "b:r", "a:r", "r:")
    )

    expect(shape(rows[0]).bottom).toEqual([
      "0>0/straight",
      "0>1/merge-in",
      "0>2/merge-in",
    ])
    expect(rows.slice(1, 4).map((row) => row.column)).toEqual([2, 1, 0])
    expect(shape(rows[4]).top).toEqual([
      "0>0/straight",
      "1>0/branch-out",
      "2>0/branch-out",
    ])
    expect(columns).toBe(3)
  })

  it("joins a merge parent another lane already waits for", () => {
    // f is already awaited by the lane of g when m merges it.
    const { rows } = layoutGraph(graph("g:f", "m:b,f", "f:a", "b:a", "a:"))

    expect(shape(rows[1]).bottom).toEqual([
      "0>0/straight",
      "1>1/straight",
      "1>0/merge-in",
    ])
  })

  it("ends a root's lane and lays a second root apart", () => {
    const { rows } = layoutGraph(graph("m:a,z", "a:", "z:"))

    expect(shape(rows[1])).toEqual({
      column: 0,
      top: ["0>0/straight", "1>1/straight"],
      bottom: ["1>1/straight"],
    })
    expect(shape(rows[2])).toEqual({
      column: 1,
      top: ["1>1/straight"],
      bottom: [],
    })
  })

  it("keeps a lane open to the bottom when the parent is not loaded yet", () => {
    const { rows } = layoutGraph(graph("c:b", "b:a"))

    expect(shape(rows[1]).bottom).toEqual(["0>0/straight"])
  })

  it("lays out the first rows the same, whatever follows", () => {
    const all = graph("m:b,f", "f:e", "b:a", "e:a", "n:a,x", "a:r", "x:r", "r:")
    const firstPage = layoutGraph(all.slice(0, 3))
    const whole = layoutGraph(all)

    expect(whole.rows.slice(0, 3)).toEqual(firstPage.rows)
  })

  it("ignores a parent listed twice", () => {
    const { rows } = layoutGraph(graph("m:a,a", "a:"))

    expect(shape(rows[0]).bottom).toEqual(["0>0/straight"])
  })

  it("cycles through the palette", () => {
    const tips = Array.from(
      { length: LANE_COLOUR_COUNT + 1 },
      (_, index) => `t${index}:r`
    )
    const { rows } = layoutGraph(graph(...tips, "r:"))

    expect(rows.every((row) => row.colour < LANE_COLOUR_COUNT)).toBe(true)
    expect(rows[LANE_COLOUR_COUNT]?.colour).toBe(rows[0]?.colour)
  })

  it("draws a stash on a branch's tip right of it, the tip in its own column", () => {
    // The work was stashed on c, the tip of the only branch.
    const { rows, columns } = layoutGraph(graph("*s:c", "c:b", "b:"))

    expect(rows.map((row) => row.node)).toEqual(["stash", "commit", "commit"])
    expect(shape(rows[0])).toEqual({
      column: 1,
      top: [],
      bottom: ["1>1/straight~"],
    })
    expect(shape(rows[1])).toEqual({
      column: 0,
      top: ["1>0/branch-out~"],
      bottom: ["0>0/straight"],
    })
    expect(columns).toBe(2)
  })

  it("lays the history out as it would without the stash", () => {
    const history = graph("m:b,f", "f:a", "b:a", "a:")
    const withStashes = graph("*s:m", "m:b,f", "f:a", "*t:b", "b:a", "a:")
    const plain = layoutGraph(history).rows.map(shape)

    const stashed = layoutGraph(withStashes).rows.filter(
      (row) => row.node === "commit"
    )

    expect(stashed.map((row) => row.column)).toEqual(
      plain.map((row) => row.column)
    )
  })

  it("draws a stash on a commit a lane awaits right of that lane", () => {
    // c's lane waits for b when the stash on b comes.
    const { rows } = layoutGraph(graph("c:b", "*s:b", "b:a", "a:"))

    expect(shape(rows[1])).toEqual({
      column: 1,
      top: ["0>0/straight"],
      bottom: ["0>0/straight", "1>1/straight~"],
    })
    expect(shape(rows[2]).top).toEqual(["0>0/straight", "1>0/branch-out~"])
  })

  it("keeps a stash's lane dashed down to its base, past other rows", () => {
    const { rows } = layoutGraph(graph("*s:a", "c:b", "b:a", "a:"))

    expect(rows[0]?.column).toBe(1)
    expect(shape(rows[1]).top).toEqual(["1>1/straight~"])
    expect(shape(rows[2]).bottom).toEqual(["0>0/straight", "1>1/straight~"])
    expect(shape(rows[3]).top).toEqual(["0>0/straight", "1>0/branch-out~"])
  })

  it("gives two stashes on one base a column each", () => {
    const { rows } = layoutGraph(graph("*s:c", "*t:c", "c:"))

    expect(rows.map((row) => row.column)).toEqual([1, 2, 0])
    expect(shape(rows[2]).top).toEqual(["1>0/branch-out~", "2>0/branch-out~"])
  })

  it("never lets a merge join a stash's lane", () => {
    // m merges f while the stash's lane waits for f too.
    const { rows } = layoutGraph(graph("*s:f", "m:b,f", "f:a", "b:a", "a:"))

    const merge = rows[1]?.bottom.find(({ kind }) => kind === "merge-in")
    expect(merge?.line).toBe("solid")
    expect(merge?.to).not.toBe(rows[0]?.column)
  })

  it("keeps a stash's lane open while its base is not loaded", () => {
    const { rows } = layoutGraph(graph("c:b", "*s:b"))

    expect(shape(rows[1]).bottom).toEqual(["0>0/straight", "1>1/straight~"])
  })

  it("lays out a long history quickly", () => {
    const length = 20_000
    const commits = graph(
      ...Array.from({ length }, (_, index) =>
        index === length - 1 ? `c${index}:` : `c${index}:c${index + 1}`
      )
    )
    const started = performance.now()

    const { rows } = layoutGraph(commits)

    expect(rows).toHaveLength(length)
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
