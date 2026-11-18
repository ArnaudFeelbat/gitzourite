import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { FolderPicker } from "./application/ports/folder-picker"
import type { RepositoryLocator } from "./application/ports/repository-locator"
import type { WorkspaceStore } from "./application/ports/workspace-store"
import {
  MOCK_FOLDER_CHOICES,
  MOCK_NOMINAL_WORKSPACE,
  MockMachine,
} from "./infrastructure/mock/mock-machine"
import { MockFolderPicker } from "./infrastructure/mock/mock-folder-picker"
import { MockRepositoryLocator } from "./infrastructure/mock/mock-repository-locator"
import { MockWorkspaceStore } from "./infrastructure/mock/mock-workspace-store"
import { TauriFolderPicker } from "./infrastructure/tauri/tauri-folder-picker"
import { TauriRepositoryLocator } from "./infrastructure/tauri/tauri-repository-locator"
import { TauriWorkspaceStore } from "./infrastructure/tauri/tauri-workspace-store"

export interface RepositoryServices {
  readonly locator: RepositoryLocator
  readonly folders: FolderPicker
  readonly workspace: WorkspaceStore
}

export type RepositoryOverrides = Partial<RepositoryServices>

export function createRepositoryServices(
  config: AppConfig,
  overrides: RepositoryOverrides = {},
  mocks: MockEnvironment = createMockEnvironment()
): RepositoryServices {
  return { ...createAdapters(config, mocks), ...overrides }
}

// The only code that names the repositories' adapters.
function createAdapters(
  config: AppConfig,
  { world, clock }: MockEnvironment
): RepositoryServices {
  const { dataSource } = config
  switch (dataSource) {
    case "tauri":
      return {
        locator: new TauriRepositoryLocator(),
        folders: new TauriFolderPicker(),
        workspace: new TauriWorkspaceStore(),
      }
    case "mock":
      return {
        locator: new MockRepositoryLocator(new MockMachine(), world, clock),
        folders: new MockFolderPicker(MOCK_FOLDER_CHOICES),
        workspace: new MockWorkspaceStore(MOCK_NOMINAL_WORKSPACE),
      }
    default:
      return assertNever(dataSource)
  }
}
