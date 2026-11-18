import type { HistoryOverrides } from "@/modules/history/composition"
import { instantClock } from "@/modules/history/infrastructure/mock/mock-clock"
import { MockCommitHistory } from "@/modules/history/infrastructure/mock/mock-commit-history"
import { MockCommitInspector } from "@/modules/history/infrastructure/mock/mock-commit-inspector"
import { vi } from "vitest"

/** The history's mocks, answering at once, for UI tests. */
export function instantHistory(): Required<HistoryOverrides> {
  return {
    history: new MockCommitHistory(instantClock),
    inspector: new MockCommitInspector(instantClock),
  }
}

/**
 * Gives every element a size: jsdom lays nothing out, and a virtualized
 * list renders only the rows that fit its height. Undone after each test
 * by the setup's `vi.restoreAllMocks()`.
 */
export function giveElementsASize(width = 1000, height = 600): void {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height)
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width)
}
