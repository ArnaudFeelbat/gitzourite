import { createElement } from "react"
import { describe, expect, it } from "vitest"

import { detailPanelOf } from "./module"

const COMMIT_PANEL = createElement("p", null, "commit")
const FILE_PANEL = createElement("p", null, "file")

describe("detailPanelOf", () => {
  it("takes the deepest route's detail panel", () => {
    expect(
      detailPanelOf([
        undefined,
        { detailPanel: COMMIT_PANEL },
        { detailPanel: FILE_PANEL },
      ])
    ).toBe(FILE_PANEL)
  })

  it("skips routes that declare none, or something else", () => {
    expect(
      detailPanelOf([{ detailPanel: COMMIT_PANEL }, { title: "x" }, null])
    ).toBe(COMMIT_PANEL)
  })

  it("leaves the placeholder when no route declares one", () => {
    expect(detailPanelOf([undefined, { detailPanel: "nope" }])).toBeNull()
  })
})
