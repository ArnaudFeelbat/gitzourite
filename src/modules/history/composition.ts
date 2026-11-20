import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { CommitHistory } from "./application/ports/commit-history"
import type { CommitInspector } from "./application/ports/commit-inspector"
import type { GraphPreferences } from "./application/ports/graph-preferences"
import { MockCommitHistory } from "./infrastructure/mock/mock-commit-history"
import { MockCommitInspector } from "./infrastructure/mock/mock-commit-inspector"
import { MockGraphPreferences } from "./infrastructure/mock/mock-graph-preferences"
import { TauriCommitHistory } from "./infrastructure/tauri/tauri-commit-history"
import { TauriCommitInspector } from "./infrastructure/tauri/tauri-commit-inspector"
import { TauriGraphPreferences } from "./infrastructure/tauri/tauri-graph-preferences"

export interface HistoryServices {
  readonly history: CommitHistory
  readonly inspector: CommitInspector
  readonly preferences: GraphPreferences
}

export type HistoryOverrides = Partial<HistoryServices>

export function createHistoryServices(
  config: AppConfig,
  overrides: HistoryOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): HistoryServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the history's adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): HistoryServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        history: new TauriCommitHistory(),
        inspector: new TauriCommitInspector(),
        preferences: new TauriGraphPreferences(),
      }
    case "mock":
      return {
        history: new MockCommitHistory(world, clock),
        inspector: new MockCommitInspector(world, clock),
        preferences: new MockGraphPreferences(),
      }
    default:
      return assertNever(dataSource)
  }
}
