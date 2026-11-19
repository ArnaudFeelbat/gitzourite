import { describe, expect, it } from "vitest"

import { GATEWAY_ERROR_KINDS } from "@/shared/application"

import { openPageErrorKey } from "./open-page-error-text"

describe("openPageErrorKey", () => {
  it("says only https links open when the URL is refused", () => {
    expect(openPageErrorKey("rejected")).toBe("openPage.refused")
  })

  it("speaks of the browser, not of git, when it did not open", () => {
    expect(openPageErrorKey("failed")).toBe("openPage.noBrowser")
  })

  it("leaves the other failures to the shared sentences", () => {
    const shared = GATEWAY_ERROR_KINDS.filter(
      (kind) => openPageErrorKey(kind) === null
    )

    expect(shared).toEqual([
      "unavailable",
      "not-found",
      "conflict",
      "unauthorized",
      "rate-limited",
      "invalid-response",
      "git-missing",
    ])
  })
})
