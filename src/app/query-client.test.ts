import { describe, expect, it } from "vitest"

import { GatewayError } from "@/shared/application"

import { createQueryClient } from "./query-client"

function retryRule() {
  const retry = createQueryClient().getDefaultOptions().queries?.retry
  if (typeof retry !== "function") {
    throw new Error("The query client no longer decides retries per error")
  }
  return retry
}

describe("createQueryClient", () => {
  it("retries a side that does not answer, twice", () => {
    const retry = retryRule()
    const unavailable = new GatewayError("unavailable")

    expect(retry(0, unavailable)).toBe(true)
    expect(retry(1, unavailable)).toBe(true)
    expect(retry(2, unavailable)).toBe(false)
  })

  it.each(["git-missing", "rejected", "not-found"] as const)(
    "never retries %s, an answer that will not change",
    (kind) => {
      expect(retryRule()(0, new GatewayError(kind))).toBe(false)
    }
  )
})
