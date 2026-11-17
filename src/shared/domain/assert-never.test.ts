import { describe, expect, it } from "vitest"

import { assertNever } from "./assert-never"

describe("assertNever", () => {
  it("fails loudly when a variant the types ruled out arrives at run time", () => {
    // @ts-expect-error: simulates an unparsed value carrying a variant the union lacks
    expect(() => assertNever("surprise")).toThrow(
      'Unhandled variant: "surprise"'
    )
  })
})
