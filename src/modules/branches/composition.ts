import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { BranchCatalog } from "./application/ports/branch-catalog"
import type { BranchOperations } from "./application/ports/branch-operations"
import type { RemoteSync } from "./application/ports/remote-sync"
import { MockBranchCatalog } from "./infrastructure/mock/mock-branch-catalog"
import { MockBranchOperations } from "./infrastructure/mock/mock-branch-operations"
import { MockRemoteSync } from "./infrastructure/mock/mock-remote-sync"
import { TauriBranchCatalog } from "./infrastructure/tauri/tauri-branch-catalog"
import { TauriBranchOperations } from "./infrastructure/tauri/tauri-branch-operations"
import { TauriRemoteSync } from "./infrastructure/tauri/tauri-remote-sync"

export interface BranchServices {
  readonly catalog: BranchCatalog
  readonly operations: BranchOperations
  readonly remotes: RemoteSync
}

export type BranchOverrides = Partial<BranchServices>

export function createBranchServices(
  config: AppConfig,
  overrides: BranchOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): BranchServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the branches' adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): BranchServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        catalog: new TauriBranchCatalog(),
        operations: new TauriBranchOperations(),
        remotes: new TauriRemoteSync(),
      }
    case "mock":
      return {
        catalog: new MockBranchCatalog(world, clock),
        operations: new MockBranchOperations(world, clock),
        remotes: new MockRemoteSync(world, clock),
      }
    default:
      return assertNever(dataSource)
  }
}
