import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { fictionalRepository } from "@/test/branches"

import { describeFileOpenerContract } from "../../application/ports/file-opener.contract"
import { MockFileOpener } from "./mock-file-opener"

const LANTERNE = fictionalRepository("lanterne")

describeFileOpenerContract(() => ({
  opener: new MockFileOpener(instantClock),
  repository: LANTERNE,
  file: "package.json",
}))

describe("MockFileOpener", () => {
  it("records what it was asked to open, in order", async () => {
    const opener = new MockFileOpener(instantClock)

    await opener.open(LANTERNE, "package.json")
    await opener.open(LANTERNE, "docs/guide-en.md")

    expect(opener.opened).toEqual([
      { repository: LANTERNE, path: "package.json" },
      { repository: LANTERNE, path: "docs/guide-en.md" },
    ])
  })
})
