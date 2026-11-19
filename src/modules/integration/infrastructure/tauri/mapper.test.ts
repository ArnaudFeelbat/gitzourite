import { describe, expect, it } from "vitest"

import {
  MalformedAnswer,
  operationStatusFromDto,
  outcomeFromDto,
  rewrittenFromDto,
} from "./mapper"

const HEAD = "a".repeat(40)
const CONFLICTS = [{ path: "package.json", kind: "both-modified" }] as const

describe("outcomeFromDto", () => {
  it("brands the new HEAD", () => {
    expect(outcomeFromDto({ kind: "done", head: HEAD })).toEqual({
      kind: "done",
      head: HEAD,
    })
  })

  it("keeps nothing to bring in and conflicts as they are", () => {
    expect(outcomeFromDto({ kind: "up-to-date" })).toEqual({
      kind: "up-to-date",
    })
    expect(
      outcomeFromDto({ kind: "conflicted", conflicts: [...CONFLICTS] })
    ).toEqual({ kind: "conflicted", conflicts: CONFLICTS })
  })

  it("refuses a HEAD that is not a full commit id", () => {
    expect(() => outcomeFromDto({ kind: "done", head: "abc" })).toThrow(
      MalformedAnswer
    )
  })
})

describe("operationStatusFromDto", () => {
  it("reads no operation as idle, its unmerged files kept", () => {
    expect(
      operationStatusFromDto({ operation: "none", conflicts: [...CONFLICTS] })
    ).toEqual({ kind: "idle", conflicts: CONFLICTS })
  })

  it("reads the operation in progress", () => {
    expect(
      operationStatusFromDto({ operation: "squash-merge", conflicts: [] })
    ).toEqual({ kind: "in-progress", operation: "squash-merge", conflicts: [] })
  })
})

describe("rewrittenFromDto", () => {
  it("brands the branch's new tip", () => {
    expect(rewrittenFromDto(HEAD)).toEqual({ head: HEAD })
  })

  it("refuses a tip that is not a full commit id", () => {
    expect(() => rewrittenFromDto("abc")).toThrow(MalformedAnswer)
  })
})
