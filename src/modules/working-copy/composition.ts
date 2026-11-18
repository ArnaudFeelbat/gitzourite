import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { Committer } from "./application/ports/committer"
import type { RepositoryWatcher } from "./application/ports/repository-watcher"
import type { WorkingCopy } from "./application/ports/working-copy"
import { MockCommitter } from "./infrastructure/mock/mock-committer"
import { MockRepositoryWatcher } from "./infrastructure/mock/mock-repository-watcher"
import { MockWorkingCopy } from "./infrastructure/mock/mock-working-copy"
import { TauriCommitter } from "./infrastructure/tauri/tauri-committer"
import { TauriRepositoryWatcher } from "./infrastructure/tauri/tauri-repository-watcher"
import { TauriWorkingCopy } from "./infrastructure/tauri/tauri-working-copy"

export interface WorkingCopyServices {
  readonly workingCopy: WorkingCopy
  readonly committer: Committer
  readonly watcher: RepositoryWatcher
}

export type WorkingCopyOverrides = Partial<WorkingCopyServices>

export function createWorkingCopyServices(
  config: AppConfig,
  overrides: WorkingCopyOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): WorkingCopyServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the working copy's adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): WorkingCopyServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        workingCopy: new TauriWorkingCopy(),
        committer: new TauriCommitter(),
        watcher: new TauriRepositoryWatcher(),
      }
    case "mock":
      return {
        workingCopy: new MockWorkingCopy(world, clock),
        committer: new MockCommitter(world, clock),
        watcher: new MockRepositoryWatcher(world),
      }
    default:
      return assertNever(dataSource)
  }
}
