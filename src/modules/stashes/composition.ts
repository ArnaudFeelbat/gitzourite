import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { StashCatalog } from "./application/ports/stash-catalog"
import type { StashOperations } from "./application/ports/stash-operations"
import { MockStashCatalog } from "./infrastructure/mock/mock-stash-catalog"
import { MockStashOperations } from "./infrastructure/mock/mock-stash-operations"
import { TauriStashCatalog } from "./infrastructure/tauri/tauri-stash-catalog"
import { TauriStashOperations } from "./infrastructure/tauri/tauri-stash-operations"

export interface StashServices {
  readonly catalog: StashCatalog
  readonly operations: StashOperations
}

export type StashOverrides = Partial<StashServices>

export function createStashServices(
  config: AppConfig,
  overrides: StashOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): StashServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the stashes' adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): StashServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        catalog: new TauriStashCatalog(),
        operations: new TauriStashOperations(),
      }
    case "mock":
      return {
        catalog: new MockStashCatalog(world, clock),
        operations: new MockStashOperations(world, clock),
      }
    default:
      return assertNever(dataSource)
  }
}
