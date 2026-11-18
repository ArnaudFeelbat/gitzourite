import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { CommitHistory } from "./application/ports/commit-history"
import type { CommitInspector } from "./application/ports/commit-inspector"
import { MockCommitHistory } from "./infrastructure/mock/mock-commit-history"
import { MockCommitInspector } from "./infrastructure/mock/mock-commit-inspector"
import { TauriCommitHistory } from "./infrastructure/tauri/tauri-commit-history"
import { TauriCommitInspector } from "./infrastructure/tauri/tauri-commit-inspector"

export interface HistoryServices {
  readonly history: CommitHistory
  readonly inspector: CommitInspector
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
      }
    case "mock":
      return {
        history: new MockCommitHistory(world, clock),
        inspector: new MockCommitInspector(world, clock),
      }
    default:
      return assertNever(dataSource)
  }
}
