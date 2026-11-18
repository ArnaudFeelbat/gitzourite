import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  DEFAULT_HISTORY_QUERY,
  type HistoryQuery,
} from "../../domain/history-query"
import { useFilterText } from "./use-filter-text"

describe("useFilterText", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("searches once typing pauses", () => {
    const applyQuery = vi.fn<(query: HistoryQuery) => void>()
    const { result } = renderHook(() =>
      useFilterText(DEFAULT_HISTORY_QUERY, applyQuery)
    )

    act(() => {
      result.current.typeText("onglets")
    })
    expect(result.current.text).toBe("onglets")
    expect(applyQuery).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(300)
    })

    expect(applyQuery).toHaveBeenCalledExactlyOnceWith({
      ...DEFAULT_HISTORY_QUERY,
      text: "onglets",
    })
  })

  it("drops a search still waiting on typing when the query is set", () => {
    const applyQuery = vi.fn<(query: HistoryQuery) => void>()
    const { result } = renderHook(() =>
      useFilterText(DEFAULT_HISTORY_QUERY, applyQuery)
    )

    act(() => {
      result.current.typeText("rien de tel")
    })
    // The empty state's "Clear the filter", before the typing pause ends.
    act(() => {
      result.current.setQuery({ ...DEFAULT_HISTORY_QUERY, text: "" })
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(result.current.text).toBe("")
    expect(applyQuery.mock.calls).toEqual([
      [{ ...DEFAULT_HISTORY_QUERY, text: "" }],
    ])
  })
})
