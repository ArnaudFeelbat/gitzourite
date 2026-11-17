import { describe, expect, it } from "vitest"

import { GatewayError } from "./gateway-error"

describe("GatewayError", () => {
  it("keeps its kind across a rejected promise", async () => {
    await expect(
      Promise.reject(new GatewayError("git-missing"))
    ).rejects.toMatchObject({ name: "GatewayError", kind: "git-missing" })
  })

  it("keeps the transport failure as its cause", () => {
    const cause = new TypeError("Failed to fetch")

    expect(new GatewayError("unavailable", { cause }).cause).toBe(cause)
  })

  it("keeps what the other side said, as details", () => {
    expect(
      new GatewayError("failed", { details: "fatal: early EOF" }).details
    ).toBe("fatal: early EOF")
    expect(new GatewayError("failed").details).toBeNull()
  })

  it("is an Error, so an error boundary catches it like any other", () => {
    expect(new GatewayError("conflict")).toBeInstanceOf(Error)
  })
})
