import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { TagCatalog } from "./application/ports/tag-catalog"
import type { TagOperations } from "./application/ports/tag-operations"
import { MockTagCatalog } from "./infrastructure/mock/mock-tag-catalog"
import { MockTagOperations } from "./infrastructure/mock/mock-tag-operations"
import { TauriTagCatalog } from "./infrastructure/tauri/tauri-tag-catalog"
import { TauriTagOperations } from "./infrastructure/tauri/tauri-tag-operations"

export interface TagServices {
  readonly catalog: TagCatalog
  readonly operations: TagOperations
}

export type TagOverrides = Partial<TagServices>

export function createTagServices(
  config: AppConfig,
  overrides: TagOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): TagServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the tags' adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): TagServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        catalog: new TauriTagCatalog(),
        operations: new TauriTagOperations(),
      }
    case "mock":
      return {
        catalog: new MockTagCatalog(world, clock),
        operations: new MockTagOperations(world, clock),
      }
    default:
      return assertNever(dataSource)
  }
}
