import { describe, expect, it } from "vitest"

import type { WebPages } from "./web-pages"

export interface WebPagesFixture {
  readonly pages: WebPages
  /** The URLs the browser was asked to show, in order. */
  readonly opened: () => readonly string[]
}

/** What every WebPages must do, whatever shows the page. */
export function describeWebPagesContract(
  createFixture: () => WebPagesFixture
): void {
  describe("WebPages contract", () => {
    it("opens an https URL", async () => {
      const { pages, opened } = createFixture()

      await pages.open("https://github.com/octo/gitzourite/pull/42")

      expect(opened()).toEqual(["https://github.com/octo/gitzourite/pull/42"])
    })

    it.each([
      "http://github.com/octo/gitzourite",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "vscode://file/etc/passwd",
      "https://github.com@evil.example/",
      "/octo/gitzourite",
    ])("refuses %s, and opens nothing", async (url) => {
      const { pages, opened } = createFixture()

      await expect(pages.open(url)).rejects.toMatchObject({
        name: "GatewayError",
        kind: "rejected",
      })
      expect(opened()).toEqual([])
    })
  })
}
