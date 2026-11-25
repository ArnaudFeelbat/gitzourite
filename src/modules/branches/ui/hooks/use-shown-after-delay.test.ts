import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useShownAfterDelay } from "./use-shown-after-delay"

const DELAY_MS = 300

describe("useShownAfterDelay", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function render(running: boolean) {
    return renderHook(({ running: now }) => useShownAfterDelay(now, DELAY_MS), {
      initialProps: { running },
    })
  }

  it("says nothing before the delay, then that it runs", () => {
    const { result } = render(true)

    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 1)
    })
    expect(result.current).toBe(false)

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current).toBe(true)
  })

  it("never says it runs when it stops before the delay", () => {
    const { result, rerender } = render(true)

    rerender({ running: false })
    act(() => {
      vi.advanceTimersByTime(DELAY_MS * 2)
    })

    expect(result.current).toBe(false)
  })

  it("stops at once, and waits the whole delay when it runs again", () => {
    const { result, rerender } = render(true)
    act(() => {
      vi.advanceTimersByTime(DELAY_MS)
    })

    rerender({ running: false })
    expect(result.current).toBe(false)

    rerender({ running: true })
    expect(result.current).toBe(false)
    act(() => {
      vi.advanceTimersByTime(DELAY_MS)
    })
    expect(result.current).toBe(true)
  })

  it("never says it runs while nothing runs", () => {
    const { result } = render(false)

    act(() => {
      vi.advanceTimersByTime(DELAY_MS * 2)
    })

    expect(result.current).toBe(false)
  })
})
