import { describe, expect, it } from "vitest"

import { parseConfig } from "./config"

describe("parseConfig", () => {
  it("reads the Rust side inside the Tauri window by default", () => {
    expect(parseConfig({}, true)).toEqual({ dataSource: "tauri" })
  })

  it("falls back to the mocks in a plain browser", () => {
    expect(parseConfig({}, false)).toEqual({ dataSource: "mock" })
  })

  it("uses the mocks when asked to, even inside the Tauri window", () => {
    expect(parseConfig({ VITE_DATA_SOURCE: "mock" }, true)).toEqual({
      dataSource: "mock",
    })
  })

  it("treats a blank value as unset", () => {
    expect(parseConfig({ VITE_DATA_SOURCE: " " }, false)).toEqual({
      dataSource: "mock",
    })
  })

  it("refuses the Rust side outside the Tauri window", () => {
    expect(() => parseConfig({ VITE_DATA_SOURCE: "tauri" }, false)).toThrow(
      "VITE_DATA_SOURCE=tauri needs the Tauri window"
    )
  })

  it("refuses a data source it does not know, naming the variable", () => {
    expect(() => parseConfig({ VITE_DATA_SOURCE: "rest" }, true)).toThrow(
      "VITE_DATA_SOURCE"
    )
  })
})
