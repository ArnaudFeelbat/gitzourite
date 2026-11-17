import { describe, expect, it } from "vitest"

import { fail, succeed, type Result } from "./result"

function half(value: number): Result<number, "odd"> {
  return value % 2 === 0 ? succeed(value / 2) : fail("odd")
}

describe("Result", () => {
  it("carries the value of a success", () => {
    expect(half(4)).toEqual({ ok: true, value: 2 })
  })

  it("carries the reason of a failure", () => {
    expect(half(3)).toEqual({ ok: false, error: "odd" })
  })
})
