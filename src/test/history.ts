import type { HistoryOverrides } from "@/modules/history/composition"
import { MockCommitHistory } from "@/modules/history/infrastructure/mock/mock-commit-history"
import { MockCommitInspector } from "@/modules/history/infrastructure/mock/mock-commit-inspector"
import { MockGraphPreferences } from "@/modules/history/infrastructure/mock/mock-graph-preferences"
import {
  historyOf,
  type MockHistory,
} from "@/modules/history/infrastructure/mock/mock-history"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { vi } from "vitest"

/**
 * The history's mocks on `mocks`, for a UI test that watches them: pass the
 * same environment to renderApp, so they share its world.
 */
export function instantHistory({
  world,
  clock,
}: MockEnvironment): Required<HistoryOverrides> {
  return {
    history: new MockCommitHistory(world, clock),
    inspector: new MockCommitInspector(world, clock),
    preferences: new MockGraphPreferences(),
  }
}

/** The fictional repository at `path` as it starts, read as the history. */
export function seededHistory(path: string): MockHistory {
  return historyOf(new MockGitWorld().repository(path))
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
