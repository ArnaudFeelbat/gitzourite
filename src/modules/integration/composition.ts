import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { CherryPicker } from "./application/ports/cherry-picker"
import type { ConflictResolver } from "./application/ports/conflict-resolver"
import type { FileOpener } from "./application/ports/file-opener"
import type { HistoryRewriter } from "./application/ports/history-rewriter"
import type { Merger } from "./application/ports/merger"
import type { Puller } from "./application/ports/puller"
import type { Reverter } from "./application/ports/reverter"
import { MockCherryPicker } from "./infrastructure/mock/mock-cherry-picker"
import { MockConflictResolver } from "./infrastructure/mock/mock-conflict-resolver"
import { MockFileOpener } from "./infrastructure/mock/mock-file-opener"
import { MockHistoryRewriter } from "./infrastructure/mock/mock-history-rewriter"
import { MockMerger } from "./infrastructure/mock/mock-merger"
import { MockPuller } from "./infrastructure/mock/mock-puller"
import { MockReverter } from "./infrastructure/mock/mock-reverter"
import { TauriCherryPicker } from "./infrastructure/tauri/tauri-cherry-picker"
import { TauriConflictResolver } from "./infrastructure/tauri/tauri-conflict-resolver"
import { TauriFileOpener } from "./infrastructure/tauri/tauri-file-opener"
import { TauriHistoryRewriter } from "./infrastructure/tauri/tauri-history-rewriter"
import { TauriMerger } from "./infrastructure/tauri/tauri-merger"
import { TauriPuller } from "./infrastructure/tauri/tauri-puller"
import { TauriReverter } from "./infrastructure/tauri/tauri-reverter"

export interface IntegrationServices {
  readonly merger: Merger
  readonly puller: Puller
  readonly cherryPicker: CherryPicker
  readonly reverter: Reverter
  readonly historyRewriter: HistoryRewriter
  readonly resolver: ConflictResolver
  readonly opener: FileOpener
}

export type IntegrationOverrides = Partial<IntegrationServices>

export function createIntegrationServices(
  config: AppConfig,
  overrides: IntegrationOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): IntegrationServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the integration's adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): IntegrationServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        merger: new TauriMerger(),
        puller: new TauriPuller(),
        cherryPicker: new TauriCherryPicker(),
        reverter: new TauriReverter(),
        historyRewriter: new TauriHistoryRewriter(),
        resolver: new TauriConflictResolver(),
        opener: new TauriFileOpener(),
      }
    case "mock":
      return {
        merger: new MockMerger(world, clock),
        puller: new MockPuller(world, clock),
        cherryPicker: new MockCherryPicker(world, clock),
        reverter: new MockReverter(world, clock),
        historyRewriter: new MockHistoryRewriter(world, clock),
        resolver: new MockConflictResolver(world, clock),
        opener: new MockFileOpener(clock),
      }
    default:
      return assertNever(dataSource)
  }
}
