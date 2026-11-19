import type { AppConfig } from "@/composition/config"
import { assertNever } from "@/shared/domain"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import type { FolderPicker } from "./application/ports/folder-picker"
import type { RepositoryLocator } from "./application/ports/repository-locator"
import type { WorkspaceStore } from "./application/ports/workspace-store"
import type { Worktrees } from "./application/ports/worktrees"
import {
  MOCK_FOLDER_CHOICES,
  MOCK_NOMINAL_WORKSPACE,
  MockMachine,
} from "./infrastructure/mock/mock-machine"
import { MockFolderPicker } from "./infrastructure/mock/mock-folder-picker"
import { MockRepositoryLocator } from "./infrastructure/mock/mock-repository-locator"
import { MockWorkspaceStore } from "./infrastructure/mock/mock-workspace-store"
import { MockWorktrees } from "./infrastructure/mock/mock-worktrees"
import { TauriFolderPicker } from "./infrastructure/tauri/tauri-folder-picker"
import { TauriRepositoryLocator } from "./infrastructure/tauri/tauri-repository-locator"
import { TauriWorkspaceStore } from "./infrastructure/tauri/tauri-workspace-store"
import { TauriWorktrees } from "./infrastructure/tauri/tauri-worktrees"

export interface RepositoryServices {
  readonly locator: RepositoryLocator
  readonly folders: FolderPicker
  readonly workspace: WorkspaceStore
  readonly worktrees: Worktrees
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
        worktrees: new TauriWorktrees(),
      }
    case "mock": {
      // One machine: a work tree added is a repository the locator opens.
      const machine = new MockMachine()
      return {
        locator: new MockRepositoryLocator(machine, world, clock),
        folders: new MockFolderPicker(MOCK_FOLDER_CHOICES),
        workspace: new MockWorkspaceStore(MOCK_NOMINAL_WORKSPACE),
        worktrees: new MockWorktrees(machine, world, clock),
      }
    }
    default:
      return assertNever(dataSource)
  }
}
